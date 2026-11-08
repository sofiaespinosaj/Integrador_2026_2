import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CryptoBancarioService } from '../../datos-bancarios/application/crypto-bancario.service.js';
import {
  MSG_NO_ENCONTRADO,
  MSG_SIN_PERFIL,
} from './acciones-servicio.js';
import { CancelacionRepositorio } from './cancelacion.repositorio.js';
import { CotizarDevolucionUseCase } from './cotizar-devolucion.use-case.js';
import { NotificadorDevolucionAdminService } from './notificador-devolucion-admin.service.js';
import {
  MSG_DEVOLUCION_RADICADA,
  MSG_SERVICIO_NO_PAGADO,
  type SolicitudDevolucionRespuesta,
} from '../domain/devolucion.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { RadicarDevolucionDto } from '../presentation/dto/radicar-devolucion.dto.js';

const SIN_SESION = { autoRefreshToken: false, persistSession: false };

@Injectable()
export class RadicarDevolucionUseCase {
  private readonly logger = new Logger(RadicarDevolucionUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly servicios: ServiciosRepositorio,
    private readonly cancelacion: CancelacionRepositorio,
    private readonly cotizarDevolucion: CotizarDevolucionUseCase,
    private readonly crypto: CryptoBancarioService,
    private readonly notificadorAdmin: NotificadorDevolucionAdminService,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, { auth: SIN_SESION });
  }

  async execute(
    userId: string,
    servicioId: string,
    dto: RadicarDevolucionDto,
  ): Promise<SolicitudDevolucionRespuesta> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const { data: servicio, error: errSvc } = await this.admin
      .from('servicios')
      .select('id, cliente_id, estado, estado_pago, precio')
      .eq('id', servicioId)
      .maybeSingle();

    if (errSvc || !servicio) {
      throw new NotFoundException(MSG_NO_ENCONTRADO);
    }

    if (servicio.cliente_id !== cliente.id) {
      throw new NotFoundException(MSG_NO_ENCONTRADO);
    }

    // 1. Validación Fail-Closed: Solo servicios con pago confirmado previamente pueden solicitar reembolso (HU21 / HU42)
    if (servicio.estado_pago !== 'pagado') {
      throw new ConflictException(MSG_SERVICIO_NO_PAGADO);
    }

    if (servicio.estado === 'servicio_finalizado') {
      throw new ConflictException('No se puede cancelar ni radicar devolución para un servicio finalizado');
    }

    // 2. Idempotencia estricta: Si ya existe una solicitud de devolución para este servicio, responder con ella
    const { data: devExistente } = await this.admin
      .from('solicitudes_devolucion')
      .select('*')
      .eq('servicio_id', servicioId)
      .maybeSingle();

    if (devExistente) {
      return this.mapearRespuesta(devExistente);
    }

    // 3. Validaciones bancarias defensivas
    const numCuenta = dto.numero_cuenta?.trim() || '';
    const confCuenta = dto.confirmacion_cuenta?.trim() || '';

    let numeroCuentaEnc: string;
    let numeroCuentaMascara: string;

    if (!numCuenta) {
      // Reutilizar cuenta previamente registrada si existe
      const { data: cuentaPrevia } = await this.admin
        .from('datos_bancarios')
        .select('numero_cuenta_enc, numero_cuenta_mascara')
        .eq('usuario_id', userId)
        .maybeSingle();

      if (!cuentaPrevia?.numero_cuenta_enc || !cuentaPrevia?.numero_cuenta_mascara) {
        throw new BadRequestException('El número de cuenta es obligatorio.');
      }
      numeroCuentaEnc = cuentaPrevia.numero_cuenta_enc;
      numeroCuentaMascara = cuentaPrevia.numero_cuenta_mascara;
    } else {
      if (numCuenta !== confCuenta) {
        throw new BadRequestException('El número de cuenta y la confirmación no coinciden.');
      }

      if ((dto.banco === 'Nequi' || dto.banco === 'Daviplata') && !/^3\d{9}$/.test(numCuenta)) {
        throw new BadRequestException(
          `Para cuentas ${dto.banco}, el número de cuenta debe ser tu celular de 10 dígitos iniciando en 3.`,
        );
      }

      numeroCuentaEnc = this.crypto.encriptar(numCuenta);
      numeroCuentaMascara = this.crypto.enmascarar(numCuenta);
    }

    // 4. Cotización dinámica de devolución (% penalización y montos de BD)
    const cotizacion = await this.cotizarDevolucion.execute(userId, servicioId);

    // 5. Inmutabilidad de identidad antifraude: precargar datos directamente del perfil verificado del cliente
    const titularNombre = cotizacion.datosPrecargados.titularNombre;
    const tipoDocumento = cotizacion.datosPrecargados.tipoDocumento;
    const numeroDocumento = cotizacion.datosPrecargados.numeroDocumento;
    const emailOficial = cotizacion.datosPrecargados.correoNotificacion;

    // 7. Si el servicio aún no estaba cancelado, cancelarlo obligatoriamente
    // Si la cancelación falla (ej. estado no apto o ya avanzó), aborta la radicación (fail-closed)
    if (servicio.estado !== 'cancelado') {
      await this.cancelacion.cancelar(userId, servicioId, null);
    }

    // 8. Persistir en public.solicitudes_devolucion
    const { data: nuevaDev, error: errInsert } = await this.admin
      .from('solicitudes_devolucion')
      .insert({
        servicio_id: servicioId,
        cliente_id: cliente.id,
        usuario_id: userId,
        monto_pagado: cotizacion.montoPagado,
        es_cancelacion_tardia: cotizacion.esCancelacionTardia,
        porcentaje_penalizacion: cotizacion.porcentajePenalizacion,
        monto_penalizacion: cotizacion.montoPenalizacion,
        monto_a_devolver: cotizacion.montoADevolver,
        motivo_cancelacion: dto.motivo_cancelacion?.trim() || null,
        titular_nombre: titularNombre,
        tipo_documento: tipoDocumento,
        numero_documento: numeroDocumento,
        banco: dto.banco.trim(),
        tipo_cuenta: dto.tipo_cuenta,
        numero_cuenta_enc: numeroCuentaEnc,
        numero_cuenta_mascara: numeroCuentaMascara,
        correo_notificacion: emailOficial,
        estado: 'pendiente',
      })
      .select('*')
      .single();

    let registroFinal = nuevaDev;

    if (errInsert || !registroFinal) {
      // Manejo de condición de carrera concurrente (Postgres 23505: unique_violation por servicio_id)
      if (errInsert?.code === '23505') {
        const { data: devCarrera } = await this.admin
          .from('solicitudes_devolucion')
          .select('*')
          .eq('servicio_id', servicioId)
          .maybeSingle();

        if (devCarrera) {
          return this.mapearRespuesta(devCarrera);
        }
      }

      this.logger.error(`Error persistiendo solicitud de devolución para servicio ${servicioId}: ${errInsert?.message}`);
      throw new InternalServerErrorException('Error al registrar la solicitud de devolución.');
    }

    // 9. Guardar/actualizar también en public.datos_bancarios para comodidad del cliente
    try {
      await this.admin.from('datos_bancarios').upsert(
        {
          usuario_id: userId,
          rol: 'cliente',
          titular_nombre: titularNombre,
          tipo_documento: tipoDocumento,
          numero_documento: numeroDocumento,
          banco: dto.banco.trim(),
          tipo_cuenta: dto.tipo_cuenta,
          numero_cuenta_enc: numeroCuentaEnc,
          numero_cuenta_mascara: numeroCuentaMascara,
          correo_notificacion: emailOficial,
          estado_verificacion: 'pendiente',
        },
        { onConflict: 'usuario_id' },
      );
    } catch (errDb) {
      this.logger.warn(`No se pudo actualizar datos_bancarios para cliente ${userId}: ${(errDb as Error).message}`);
    }

    // 10. Notificación inmediata al Administrador (Correo + Log/Alerta HU41)
    void this.notificadorAdmin.notificarDevolucionRadicada({
      radicado: registroFinal.radicado,
      servicioId,
      clienteNombre: titularNombre,
      clienteCedula: numeroDocumento,
      clienteEmail: emailOficial,
      montoPagado: cotizacion.montoPagado,
      esCancelacionTardia: cotizacion.esCancelacionTardia,
      porcentajePenalizacion: cotizacion.porcentajePenalizacion,
      montoPenalizacion: cotizacion.montoPenalizacion,
      montoADevolver: cotizacion.montoADevolver,
      banco: dto.banco.trim(),
      tipoCuenta: dto.tipo_cuenta,
      numeroCuentaMascara,
      motivoCancelacion: dto.motivo_cancelacion,
    });

    return this.mapearRespuesta(registroFinal);
  }

  async consultar(userId: string, servicioId: string): Promise<SolicitudDevolucionRespuesta | null> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const { data: dev } = await this.admin
      .from('solicitudes_devolucion')
      .select('*')
      .eq('servicio_id', servicioId)
      .eq('cliente_id', cliente.id)
      .maybeSingle();

    if (!dev) return null;
    return this.mapearRespuesta(dev);
  }

  async listarPorUsuario(userId: string): Promise<SolicitudDevolucionRespuesta[]> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const { data: devoluciones, error } = await this.admin
      .from('solicitudes_devolucion')
      .select('*')
      .eq('cliente_id', cliente.id)
      .order('created_at', { ascending: false });

    if (error || !devoluciones) return [];
    return devoluciones.map((d) => this.mapearRespuesta(d));
  }

  private mapearRespuesta(raw: any): SolicitudDevolucionRespuesta {
    return {
      id: raw.id,
      radicado: raw.radicado,
      servicioId: raw.servicio_id,
      clienteId: raw.cliente_id,
      montoPagado: Number(raw.monto_pagado),
      montoAbonado: Number(raw.monto_pagado),
      esCancelacionTardia: Boolean(raw.es_cancelacion_tardia),
      porcentajePenalizacion: Number(raw.porcentaje_penalizacion),
      montoPenalizacion: Number(raw.monto_penalizacion),
      montoADevolver: Number(raw.monto_a_devolver),
      motivoCancelacion: raw.motivo_cancelacion,
      titularNombre: raw.titular_nombre,
      tipoDocumento: raw.tipo_documento,
      numeroDocumento: raw.numero_documento,
      banco: raw.banco,
      tipoCuenta: raw.tipo_cuenta,
      numeroCuentaMascara: raw.numero_cuenta_mascara,
      correoNotificacion: raw.correo_notificacion,
      estado: raw.estado,
      referenciaTransferencia: raw.referencia_transferencia ?? null,
      motivoRechazo: raw.motivo_rechazo ?? null,
      comprobanteUrl: raw.comprobante_url ?? null,
      gestionadoAt: raw.gestionado_at ?? null,
      aviso: MSG_DEVOLUCION_RADICADA,
      createdAt: raw.created_at,
    };
  }
}

