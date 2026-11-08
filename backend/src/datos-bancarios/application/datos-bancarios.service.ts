import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { DatosBancariosRespuesta } from '../domain/datos-bancarios.types.js';
import { CryptoBancarioService } from './crypto-bancario.service.js';
import type { RegistrarDatosBancariosDto } from '../presentation/dto/registrar-datos-bancarios.dto.js';
import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';

const SIN_SESION = { autoRefreshToken: false, persistSession: false };

function normalizarTexto(texto: string | null | undefined): string {
  if (!texto) return '';
  return texto
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

@Injectable()
export class DatosBancariosService {
  private readonly logger = new Logger(DatosBancariosService.name);
  private readonly admin: SupabaseClient;
  // Límites por usuario en ventana deslizante de 60 s (RNF-05 antifraude / mitigación DoS)
  private readonly limitadorRegistro = new LimitadorSubidas(5, 60_000);
  private readonly limitadorUpload = new LimitadorSubidas(5, 60_000);

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CryptoBancarioService,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, { auth: SIN_SESION });
  }

  /**
   * Consulta los datos bancarios del usuario autenticado (conductor o lavadero).
   * Si no tiene datos bancarios aún, retorna registrado=false con los datos de
   * identidad precargados de la base de datos (nombre, cédula/NIT).
   */
  async obtenerMiCuenta(user: AuthUser): Promise<DatosBancariosRespuesta> {
    const { data: bancarios, error } = await this.admin
      .from('datos_bancarios')
      .select('*')
      .eq('usuario_id', user.id)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error al consultar datos bancarios para ${user.id}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar datos bancarios.');
    }

    if (bancarios) {
      let certificacionUrl: string | null = null;
      if (bancarios.certificacion_bancaria_path) {
        const { data: signed } = await this.admin.storage
          .from('certificaciones-bancarias')
          .createSignedUrl(bancarios.certificacion_bancaria_path, 300);
        certificacionUrl = signed?.signedUrl ?? null;
      }

      // SEGURIDAD: Nunca descifrar ni exponer el número de cuenta plano en la respuesta.
      // Se expone exclusivamente la máscara para visualización segura en la interfaz.
      return {
        registrado: true,
        titular_nombre: bancarios.titular_nombre,
        tipo_documento: bancarios.tipo_documento,
        numero_documento: bancarios.numero_documento,
        banco: bancarios.banco,
        tipo_cuenta: bancarios.tipo_cuenta,
        numero_cuenta_mascara: bancarios.numero_cuenta_mascara,
        correo_notificacion: bancarios.correo_notificacion,
        tiene_certificacion: Boolean(bancarios.certificacion_bancaria_path),
        certificacion_url: certificacionUrl,
        estado_verificacion: bancarios.estado_verificacion,
        motivo_rechazo: bancarios.motivo_rechazo,
        es_precargado: false,
      };
    }

    // No tiene datos registrados aún: precargar datos oficiales de perfil
    const precargados = await this.obtenerDatosPrecargados(user);
    return {
      registrado: false,
      titular_nombre: precargados.titular_nombre,
      tipo_documento: precargados.tipo_documento,
      numero_documento: precargados.numero_documento,
      banco: '',
      tipo_cuenta: 'Ahorros',
      numero_cuenta_mascara: '',
      correo_notificacion: precargados.correo_notificacion,
      tiene_certificacion: false,
      estado_verificacion: 'sin_registrar',
      es_precargado: true,
    };
  }

  /**
   * Registra o actualiza la información bancaria aplicando la validación cruzada antifraude.
   */
  async registrarOActualizar(
    user: AuthUser,
    dto: RegistrarDatosBancariosDto,
  ): Promise<DatosBancariosRespuesta> {
    if (user.role !== 'conductor' && user.role !== 'lavadero' && user.role !== 'cliente') {
      throw new ForbiddenException(
        'Solo los conductores, encargados de lavadero y clientes pueden registrar datos bancarios.',
      );
    }

    // SEGURIDAD: Límite de tasa por usuario (máx 5 peticiones por minuto)
    const limite = this.limitadorRegistro.intentar(user.id);
    if (!limite.permitido) {
      throw new HttpException(
        `Demasiados intentos de registro bancario. Intenta de nuevo en ${limite.esperaSegundos} segundos.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Consultar si ya existía un registro previo para conservar número de cuenta cifrado o certificación
    const { data: previo } = await this.admin
      .from('datos_bancarios')
      .select('numero_cuenta_enc, numero_cuenta_mascara, certificacion_bancaria_path')
      .eq('usuario_id', user.id)
      .maybeSingle();

    const tieneCuentaNueva = Boolean(dto.numero_cuenta && dto.numero_cuenta.trim().length > 0);

    if (!tieneCuentaNueva && !previo?.numero_cuenta_enc) {
      throw new BadRequestException('El número de cuenta es obligatorio para el registro inicial.');
    }

    let numero_cuenta_enc = previo?.numero_cuenta_enc ?? '';
    let numero_cuenta_mascara = previo?.numero_cuenta_mascara ?? '';

    if (tieneCuentaNueva) {
      const limpia = dto.numero_cuenta!.trim();
      const confirmacion = dto.confirmacion_cuenta?.trim() ?? '';

      // 1. Validar confirmación de número de cuenta
      if (limpia !== confirmacion) {
        throw new BadRequestException('El número de cuenta y su confirmación no coinciden.');
      }

      // 2. Validación específica para Nequi o Daviplata (debe ser número celular)
      if (dto.banco === 'Nequi' || dto.banco === 'Daviplata') {
        if (!/^3\d{9}$/.test(limpia)) {
          throw new BadRequestException(
            `Para cuentas ${dto.banco}, el número de cuenta debe ser tu número de celular de 10 dígitos iniciando en 3.`,
          );
        }
      }

      numero_cuenta_enc = this.crypto.encriptar(limpia);
      numero_cuenta_mascara = this.crypto.enmascarar(limpia);
    }

    // 3. Validación cruzada antifraude obligatoria contra la base de datos
    await this.validarIdentidadContraPerfil(user, dto);

    // 4. Persistir en la base de datos
    const payload = {
      usuario_id: user.id,
      rol: user.role,
      titular_nombre: dto.titular_nombre.trim(),
      tipo_documento: dto.tipo_documento,
      numero_documento: dto.numero_documento.trim(),
      banco: dto.banco,
      tipo_cuenta: dto.tipo_cuenta,
      numero_cuenta_enc,
      numero_cuenta_mascara,
      correo_notificacion: (user.email || dto.correo_notificacion).trim().toLowerCase(),
      estado_verificacion: 'pendiente',
      motivo_rechazo: null,
      updated_at: new Date().toISOString(),
    };

    const tieneCertificacion = Boolean(previo?.certificacion_bancaria_path);

    const { error: upsertError } = await this.admin
      .from('datos_bancarios')
      .upsert(payload, { onConflict: 'usuario_id' });

    if (upsertError) {
      this.logger.error(`Error guardando datos bancarios para ${user.id}: ${upsertError.message}`);
      throw new InternalServerErrorException('No se pudo guardar la información bancaria.');
    }

    // SEGURIDAD / NEGOCIO: Cualquier cambio en datos bancarios invalida la disponibilidad operativa
    // hasta que administración valide nuevamente (RNF-05 / Candados operativos)
    await this.desactivarDisponibilidadPorCambioBancario(user);

    this.logger.log(`Datos bancarios registrados exitosamente para ${user.role} ${user.id} (estado: pendiente de aprobación)`);

    return {
      registrado: true,
      titular_nombre: payload.titular_nombre,
      tipo_documento: payload.tipo_documento,
      numero_documento: payload.numero_documento,
      banco: payload.banco,
      tipo_cuenta: payload.tipo_cuenta,
      numero_cuenta_mascara,
      correo_notificacion: payload.correo_notificacion,
      tiene_certificacion: tieneCertificacion,
      estado_verificacion: 'pendiente',
      es_precargado: false,
    };
  }

  /**
   * Sube la certificación bancaria al bucket privado de storage.
   */
  async subirCertificacion(
    user: AuthUser,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
  ): Promise<{ success: boolean; path: string }> {
    // SEGURIDAD: Límite de tasa por usuario (máx 5 subidas por minuto)
    const limite = this.limitadorUpload.intentar(user.id);
    if (!limite.permitido) {
      throw new HttpException(
        `Demasiados intentos de subida de certificación. Intenta de nuevo en ${limite.esperaSegundos} segundos.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const mimesPermitidos = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!mimesPermitidos.includes(file.mimetype)) {
      throw new BadRequestException('Formato de archivo no permitido. Solo se aceptan PDF, JPEG o PNG.');
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('El archivo excede el tamaño máximo permitido de 5 MB.');
    }

    // SEGURIDAD: Validación de Magic Bytes (firma binaria real) contra File Type Spoofing
    if (!this.validarMagicBytes(file.buffer, file.mimetype)) {
      throw new BadRequestException('El contenido del archivo no coincide con un formato PDF, JPEG o PNG válido.');
    }

    // SEGURIDAD: Verificar que el usuario tenga un registro bancario previo en el sistema
    // para evitar subir archivos huérfanos o desincronizar estados (CWE-662).
    const { data: registroExistente, error: checkError } = await this.admin
      .from('datos_bancarios')
      .select('id, certificacion_bancaria_path')
      .eq('usuario_id', user.id)
      .maybeSingle();

    if (checkError) {
      this.logger.error(`Error verificando registro bancario para ${user.id}: ${checkError.message}`);
      throw new InternalServerErrorException('Error al verificar información bancaria previa.');
    }

    if (!registroExistente) {
      throw new BadRequestException(
        'Debes registrar primero los datos de tu cuenta bancaria antes de subir la certificación oficial.',
      );
    }

    // SEGURIDAD: Si ya tenía una certificación previa, eliminar el archivo anterior en Storage
    // para evitar archivos huérfanos e inconsistencias documentales.
    if (registroExistente.certificacion_bancaria_path) {
      const { error: removeError } = await this.admin.storage
        .from('certificaciones-bancarias')
        .remove([registroExistente.certificacion_bancaria_path]);

      if (removeError) {
        this.logger.warn(
          `No se pudo eliminar certificación previa (${registroExistente.certificacion_bancaria_path}) para ${user.id}: ${removeError.message}`,
        );
      }
    }

    const extension = file.mimetype === 'application/pdf' ? 'pdf' : file.mimetype.includes('png') ? 'png' : 'jpg';
    const filePath = `${user.id}/certificacion_${Date.now()}.${extension}`;

    const { error: uploadError } = await this.admin.storage
      .from('certificaciones-bancarias')
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Error subiendo certificación para ${user.id}: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al almacenar la certificación bancaria.');
    }

    // Actualizar path en la base de datos.
    // SEGURIDAD: Cualquier cambio documental invalida la aprobación previa y vuelve el estado a 'pendiente'
    const { error: updateError } = await this.admin
      .from('datos_bancarios')
      .update({
        certificacion_bancaria_path: filePath,
        estado_verificacion: 'pendiente',
        updated_at: new Date().toISOString(),
      })
      .eq('usuario_id', user.id);

    if (updateError) {
      this.logger.error(`Error actualizando certificación para ${user.id}: ${updateError.message}`);
      throw new InternalServerErrorException('Error al vincular la certificación con tu cuenta bancaria.');
    }

    // Al volver a estado 'pendiente', se desactiva la disponibilidad hasta nueva validación
    await this.desactivarDisponibilidadPorCambioBancario(user);

    return { success: true, path: filePath };
  }

  /**
   * Valida la firma binaria (magic bytes) del archivo para evitar spoofing.
   */
  private validarMagicBytes(buffer: Buffer, mimetype: string): boolean {
    if (!buffer || buffer.length < 4) return false;

    if (mimetype === 'application/pdf') {
      // PDF comienza con '%PDF-' => 0x25 0x50 0x44 0x46
      return (
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46
      );
    }

    if (mimetype === 'image/jpeg') {
      // JPEG SOI marker: 0xFF 0xD8 0xFF
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    if (mimetype === 'image/png') {
      // PNG signature: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    }

    return false;
  }

  /**
   * Verifica si un conductor o lavadero tiene su información bancaria registrada y válida.
   * Usado por los candados de disponibilidad y activación.
   */
  async validarTieneDatosRegistrados(usuarioId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('datos_bancarios')
      .select('id, estado_verificacion, certificacion_bancaria_path')
      .eq('usuario_id', usuarioId)
      .maybeSingle();

    if (error || !data) {
      return false;
    }

    return (
      data.estado_verificacion === 'aprobado' &&
      Boolean(data.certificacion_bancaria_path)
    );
  }

  // --- Helpers de validación e identidad ---

  private async obtenerDatosPrecargados(user: AuthUser): Promise<{
    titular_nombre: string;
    tipo_documento: string;
    numero_documento: string;
    correo_notificacion: string;
  }> {
    let titular = '';
    let tipoDoc = 'CC';
    let doc = '';
    let correo = '';

    const { data: authData } = await this.admin.auth.admin.getUserById(user.id);
    correo = authData?.user?.email ?? '';

    if (user.role === 'conductor') {
      const { data: conductor } = await this.admin
        .from('conductores')
        .select('nombre, apellido, cedula')
        .eq('user_id', user.id)
        .maybeSingle();

      if (conductor) {
        titular = [conductor.nombre, conductor.apellido].filter(Boolean).join(' ').trim();
        doc = conductor.cedula ?? '';
      }
    } else if (user.role === 'lavadero') {
      const { data: lavadero } = await this.admin
        .from('lavaderos')
        .select('nombre, nit')
        .eq('usuario_id', user.id)
        .maybeSingle();

      if (lavadero) {
        titular = lavadero.nombre ?? '';
        tipoDoc = 'NIT';
        doc = lavadero.nit ?? '';
      }
    } else if (user.role === 'cliente') {
      const { data: cliente } = await this.admin
        .from('clientes')
        .select('nombre, apellido, cedula, tipo_documento')
        .eq('user_id', user.id)
        .maybeSingle();

      if (cliente) {
        titular = [cliente.nombre, cliente.apellido].filter(Boolean).join(' ').trim();
        tipoDoc = cliente.tipo_documento ?? 'CC';
        doc = cliente.cedula ?? '';
      }
    }

    return {
      titular_nombre: titular,
      tipo_documento: tipoDoc,
      numero_documento: doc,
      correo_notificacion: correo,
    };
  }

  private async validarIdentidadContraPerfil(
    user: AuthUser,
    dto: RegistrarDatosBancariosDto,
  ): Promise<void> {
    if (user.role === 'conductor') {
      const { data: conductor, error } = await this.admin
        .from('conductores')
        .select('id, nombre, apellido, cedula')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) {
        this.logger.error(`Error consultando perfil de conductor para validación bancaria: ${error.message}`);
        throw new InternalServerErrorException('Error al consultar el perfil oficial para validación de identidad.');
      }

      if (!conductor) {
        throw new ForbiddenException('Perfil de conductor no encontrado.');
      }

      if (!conductor.cedula?.trim() || !conductor.apellido?.trim()) {
        throw new BadRequestException(
          'Debes completar la verificación de identidad oficial de tu perfil antes de registrar datos bancarios.',
        );
      }

      const docOficial = normalizarTexto(conductor.cedula);
      const docIngresado = normalizarTexto(dto.numero_documento);

      if (docOficial !== docIngresado) {
        throw new UnprocessableEntityException(
          'El número de documento ingresado no coincide con el documento de identidad registrado en tu perfil.',
        );
      }

      // Validar coincidencia de nombre (debe contener el apellido oficial)
      const nombreOficial = normalizarTexto(`${conductor.nombre} ${conductor.apellido}`);
      const nombreIngresado = normalizarTexto(dto.titular_nombre);
      const apellidoOficial = normalizarTexto(conductor.apellido);

      if (nombreOficial && !nombreIngresado.includes(apellidoOficial)) {
        throw new UnprocessableEntityException(
          'El nombre del titular de la cuenta debe coincidir con la identidad del conductor registrado en la plataforma.',
        );
      }
    } else if (user.role === 'lavadero') {
      const { data: lavadero, error } = await this.admin
        .from('lavaderos')
        .select('id, nombre, nit')
        .eq('usuario_id', user.id)
        .maybeSingle();

      if (error) {
        this.logger.error(`Error consultando perfil de lavadero para validación bancaria: ${error.message}`);
        throw new InternalServerErrorException('Error al consultar el perfil oficial para validación de identidad.');
      }

      if (!lavadero) {
        throw new ForbiddenException('Establecimiento de lavadero no encontrado para este usuario.');
      }

      if (!lavadero.nit?.trim()) {
        throw new BadRequestException(
          'Debes registrar el NIT oficial en el perfil de tu lavadero antes de registrar datos bancarios.',
        );
      }

      const nitOficial = normalizarTexto(lavadero.nit);
      const docIngresado = normalizarTexto(dto.numero_documento);

      if (nitOficial !== docIngresado) {
        throw new UnprocessableEntityException(
          'El número de documento ingresado no coincide con el NIT registrado del lavadero.',
        );
      }
    } else if (user.role === 'cliente') {
      const { data: cliente, error } = await this.admin
        .from('clientes')
        .select('id, nombre, apellido, cedula')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) {
        this.logger.error(`Error consultando perfil de cliente para validación bancaria: ${error.message}`);
        throw new InternalServerErrorException('Error al consultar el perfil oficial para validación de identidad.');
      }

      if (!cliente) {
        throw new ForbiddenException('Perfil de cliente no encontrado.');
      }

      const nombreOficial = normalizarTexto([cliente.nombre, cliente.apellido].filter(Boolean).join(' '));
      const titularIngresado = normalizarTexto(dto.titular_nombre);
      const docOficial = normalizarTexto(cliente.cedula);
      const docIngresado = normalizarTexto(dto.numero_documento);

      if (nombreOficial && !titularIngresado.includes(nombreOficial) && !nombreOficial.includes(titularIngresado)) {
        throw new UnprocessableEntityException(
          'El nombre del titular ingresado debe coincidir con el cliente registrado en la plataforma.',
        );
      }

      if (docOficial && docOficial !== docIngresado) {
        throw new UnprocessableEntityException(
          'El número de documento ingresado no coincide con la cédula del cliente registrado.',
        );
      }
    }
  }

  private async desactivarDisponibilidadPorCambioBancario(user: AuthUser): Promise<void> {
    if (user.role === 'conductor') {
      const { error } = await this.admin
        .from('conductores')
        .update({ estado_disponibilidad: 'inactivo' })
        .eq('user_id', user.id);

      if (error) {
        this.logger.warn(`No se pudo desactivar disponibilidad de conductor ${user.id}: ${error.message}`);
      }
    } else if (user.role === 'lavadero') {
      const { error } = await this.admin
        .from('lavaderos')
        .update({ estado: 'inactivo', visible_en_catalogo: false })
        .eq('usuario_id', user.id);

      if (error) {
        this.logger.warn(`No se pudo desactivar lavadero ${user.id}: ${error.message}`);
      }
    }
  }
}
