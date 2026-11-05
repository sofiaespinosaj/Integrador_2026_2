import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { VerificacionesOrchestratorService } from '../../verificaciones/verificaciones-orchestrator.service.js';
import { FotoObligatoriaConductor } from '../../perfil-foto/application/foto-obligatoria-conductor.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type {
  DiditCreateSessionResponse,
  DiditSessionDecisionResponse,
} from '../domain/didit.types.js';
import type {
  LicenciaExtraidaData,
  VerifyLicenciaStatusResponse,
} from '../domain/didit-licencia.types.js';
import { DiditApiClient } from '../infrastructure/didit-api.client.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

// HU29: estados en los que un servicio cuenta como «en curso» para el conductor (los mismos que filtran sus consultas de
// servicio activo). Una posición solo se liga a un servicio en uno de estos estados.
const ESTADOS_EN_CURSO_CONDUCTOR: readonly string[] = [
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
];

export function extraerCategoriasDeTexto(textoODatos: unknown): string[] {
  if (!textoODatos) return [];
  const str = typeof textoODatos === 'string' ? textoODatos : JSON.stringify(textoODatos);
  const matches = str.match(/\b([ABC][1-3])\b/gi);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

export function normalizarDocumento(doc: string | undefined | null): string {
  if (!doc) return '';
  return doc.toString().replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

/**
 * Extrae el primer apellido a partir del campo apellido completo.
 * Toma la primera palabra y la normaliza a mayúsculas sin tildes ni caracteres extraños.
 */
export function extraerPrimerApellido(apellidoCompleto: string | undefined | null): string {
  if (!apellidoCompleto) return '';
  const primerPalabra = apellidoCompleto.trim().split(/\s+/)[0];
  return primerPalabra
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

@Injectable()
export class DiditLicenciaService {
  private readonly logger = new Logger(DiditLicenciaService.name);
  private readonly admin: SupabaseClient;

  // Límite de intentos de creación de sesiones por conductor (RNF-05)
  private readonly intentosSesionPorUsuario = new Map<string, number[]>();
  private readonly intentosSimitPorUsuario = new Map<string, number[]>();
  private readonly intentosRuntPorUsuario = new Map<string, number[]>();
  private readonly MAX_INTENTOS_SESION = 5;
  private readonly VENTANA_INTENTOS_MS = 15 * 60 * 1000; // 15 minutos

  // Control de frecuencia y anti-spoofing para telemetría GPS (RNF: máx 1 reporte cada 2 s)
  private readonly ultimaTelemetriaPorConductor = new Map<
    string,
    { timestamp: number; latitud: number; longitud: number }
  >();
  private readonly INTERVALO_MIN_TELEMETRIA_MS = 2000;

  constructor(
    private readonly apiClient: DiditApiClient,
    private readonly config: ConfigService,
    @Optional() private readonly orchestrator?: VerificacionesOrchestratorService,
    @Optional() private readonly fotoConductor?: FotoObligatoriaConductor,
  ) {
    const url = config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, { auth: SIN_SESION });
  }

  /**
   * Inicia una sesión de Didit para escanear y validar la licencia de conducción (HU04).
   * Requiere rol 'conductor' y verificación previa de rostro/cédula (HU31).
   */
  async iniciarSesionLicencia(user: AuthUser): Promise<DiditCreateSessionResponse> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores pueden registrar su licencia de conducción.');
    }

    // 1. Rate limiting a nivel conductor/usuario (RNF-05: máx 5 sesiones cada 15 min)
    const ahora = Date.now();
    const timestamps = (this.intentosSesionPorUsuario.get(user.id) || []).filter(
      (ts) => ahora - ts < this.VENTANA_INTENTOS_MS,
    );
    if (timestamps.length >= this.MAX_INTENTOS_SESION) {
      this.logger.warn(
        `[RATE-LIMIT] Usuario ${user.id} excedió el límite de ${this.MAX_INTENTOS_SESION} sesiones de Didit en 15 minutos.`,
      );
      throw new HttpException(
        'Has superado el límite de intentos para crear sesiones de verificación (máximo 5 cada 15 minutos). Por favor espera antes de intentar nuevamente.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 2. Prerrequisito HU31: Consultar estado de identidad del conductor
    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id, user_id, cedula, rostro_verificado, estado_verificacion, vencimiento_licencia')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error al consultar conductor para user ${user.id}: ${error.message}`);
      throw new InternalServerErrorException('Error al verificar prerrequisitos del conductor.');
    }

    if (!conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    if (!conductor.rostro_verificado || !conductor.cedula) {
      throw new ForbiddenException(
        'Debes completar y tener verificada tu identidad (cédula y rostro) antes de registrar la licencia de conducción (HU31).',
      );
    }

    // 3. Si ya tiene licencia verificada/aprobada y vigente, no se permite crear nueva sesión redundante
    const yaVerificado =
      conductor.estado_verificacion === 'verificado' ||
      conductor.estado_verificacion === 'aprobado';
    if (yaVerificado && conductor.vencimiento_licencia) {
      const fechaVenc = new Date(conductor.vencimiento_licencia);
      if (!isNaN(fechaVenc.getTime()) && fechaVenc.getTime() > Date.now()) {
        throw new ConflictException(
          'Tu licencia de conducción ya se encuentra verificada y aprobada en la plataforma.',
        );
      }
    }

    // Registrar intento para el conductor
    timestamps.push(ahora);
    this.intentosSesionPorUsuario.set(user.id, timestamps);

    this.logger.log(`Creando sesión de Didit Licencia para conductor ${conductor.id} (user: ${user.id})`);
    return this.apiClient.createLicenseSession(user.id);
  }

  /**
   * Procesa el resultado de la sesión de Didit para la licencia de conducción.
   * Realiza validaciones estrictas de:
   * 1. Anti-usurpación de sesión (vendor_data === user.id)
   * 2. Coincidencia estricta Cédula == No. Licencia (Colombia)
   * 3. Fecha de vigencia > actualidad
   * 4. Categoría autorizada válida para conducir automóviles (B1, C1, etc.)
   * 5. Almacena en licencias_conduccion y licencia_categorias_autorizadas
   * 6. Actualiza estado_verificacion = 'pendiente', estado_disponibilidad = 'bloqueado'
   * 7. Emite evento para consulta de antecedentes (HU27)
   */
  async procesarResultadoLicencia(user: AuthUser, sessionId: string): Promise<VerifyLicenciaStatusResponse> {
    this.logger.log(`Procesando resultado de licencia Didit sesión ${sessionId} para usuario ${user.id}`);

    // 1. Validar prerrequisito en DB
    const { data: conductor, error: errConductor } = await this.admin
      .from('conductores')
      .select('id, user_id, cedula, nombre, apellido, rostro_verificado')
      .eq('user_id', user.id)
      .maybeSingle();

    if (errConductor || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    if (!conductor.rostro_verificado || !conductor.cedula) {
      throw new ForbiddenException(
        'Debes tener aprobada tu identidad antes de validar la licencia de conducción.',
      );
    }

    // 2. Consultar decisión en Didit
    const decisionData = await this.apiClient.getSessionDecision(sessionId);

    // SEGURIDAD: Anti-Session Hijacking
    const vendorData = (decisionData as any).vendor_data;
    if (vendorData && vendorData !== user.id) {
      this.logger.error(
        `[SEGURIDAD] El usuario ${user.id} intentó consultar la sesión de licencia ${sessionId} que pertenece a ${vendorData}`,
      );
      throw new ForbiddenException('Esta sesión de verificación no pertenece a tu cuenta.');
    }

    const rawDecision = (decisionData.decision || decisionData.status || '').toLowerCase().trim();
    this.logger.log(`Decisión de Didit Licencia para sesión ${sessionId}: ${rawDecision || 'sin decisión'}`);

    if (rawDecision === 'not started' || rawDecision === 'not_started' || rawDecision === 'created') {
      return {
        session_id: sessionId,
        resultado: 'no_iniciado',
        mensaje: 'No has completado el escaneo de tu licencia en Didit.',
      };
    }

    if (rawDecision === 'in progress' || rawDecision === 'in_progress' || rawDecision === 'pending') {
      return {
        session_id: sessionId,
        resultado: 'en_proceso',
        mensaje: 'El escaneo de tu licencia aún está en proceso de validación en Didit.',
      };
    }

    if (rawDecision !== 'approved') {
      return {
        session_id: sessionId,
        resultado: 'rechazado',
        mensaje:
          'Didit no pudo validar tu licencia de conducción. Por favor intenta de nuevo asegurándote de que sea legible y nítida.',
        motivo_rechazo: `Decisión Didit: ${rawDecision}`,
      };
    }

    // 3. Extracción de campos desde el payload de Didit
    const datosExtraidos = this.extraerDatosLicencia(decisionData);

    // 3.1. Validación de Tipo de Documento (debe ser Licencia de Conducción)
    if (datosExtraidos.tipo_documento) {
      const docTypeNorm = datosExtraidos.tipo_documento.toLowerCase().replace(/[^a-z]/g, '');
      const esLicencia =
        docTypeNorm.includes('driver') ||
        docTypeNorm.includes('driving') ||
        docTypeNorm.includes('licencia') ||
        docTypeNorm.includes('licence');

      if (!esLicencia) {
        this.logger.warn(
          `[SEGURIDAD] Documento rechazado por tipo inválido: "${datosExtraidos.tipo_documento}" para conductor ${conductor.id}`,
        );
        throw new BadRequestException(
          `El documento escaneado (${datosExtraidos.tipo_documento}) no corresponde a una licencia de conducción válida. Por favor asegúrate de escanear tu licencia de conducción física oficial.`,
        );
      }
    }

    // 3.2. Validación de País Emisor (únicamente Colombia - COL)
    if (datosExtraidos.pais_emisor || datosExtraidos.pais_emisor_nombre) {
      const pais = datosExtraidos.pais_emisor;
      const nombrePais = (datosExtraidos.pais_emisor_nombre || '').toUpperCase();
      const esColombia =
        pais === 'COL' ||
        pais === 'CO' ||
        nombrePais.includes('COLOMBIA');

      if (!esColombia) {
        const paisTexto = datosExtraidos.pais_emisor_nombre || pais;
        this.logger.warn(
          `[SEGURIDAD] Licencia extranjera rechazada (${paisTexto}) para conductor ${conductor.id}`,
        );
        throw new BadRequestException(
          `La licencia escaneada fue emitida en ${paisTexto}. Por normativa legal de transporte, solo se admiten licencias de conducción expedidas en Colombia (COL).`,
        );
      }
    }

    if (!datosExtraidos.numero_licencia || !datosExtraidos.fecha_vencimiento) {
      this.logger.warn(`Datos insuficientes extraídos de la licencia: ${JSON.stringify(datosExtraidos)}`);
      throw new BadRequestException(
        'Didit no pudo detectar con claridad el número o la fecha de vencimiento de la licencia.',
      );
    }

    // 4. Validación de Seguridad: Coincidencia Cédula == No. Licencia
    const normLicencia = normalizarDocumento(datosExtraidos.numero_licencia);
    const normCedula = normalizarDocumento(conductor.cedula);

    if (normLicencia !== normCedula) {
      this.logger.warn(
        `[SEGURIDAD] Discrepancia de documento: Cédula=${conductor.cedula} (${normCedula}) vs Licencia=${datosExtraidos.numero_licencia} (${normLicencia})`,
      );
      throw new ConflictException(
        `El número de la licencia escaneada (${datosExtraidos.numero_licencia}) no coincide con tu cédula verificada (${conductor.cedula}). Por seguridad, la licencia debe pertenecer al titular de la cuenta.`,
      );
    }

    // 5. Validación de Vigencia
    const fechaVenc = new Date(datosExtraidos.fecha_vencimiento);
    if (isNaN(fechaVenc.getTime()) || fechaVenc.getTime() <= Date.now()) {
      throw new BadRequestException(
        'La licencia de conducción se encuentra vencida o la fecha de vencimiento es inválida.',
      );
    }

    // 6. Anti-Duplicidad entre Cuentas: Verificar que la licencia no pertenezca a otra cuenta
    const { data: licenciaExistente, error: errDup } = await this.admin
      .from('licencias_conduccion')
      .select('id, conductor_id')
      .ilike('numero_licencia', datosExtraidos.numero_licencia)
      .neq('conductor_id', conductor.id)
      .maybeSingle();

    if (errDup) {
      this.logger.error(`Error verificando unicidad de licencia: ${errDup.message}`);
    }

    if (licenciaExistente) {
      this.logger.warn(
        `[SEGURIDAD] Intento de duplicidad de licencia ${datosExtraidos.numero_licencia}: conductor ${conductor.id} intentó usar una licencia ya vinculada a conductor ${licenciaExistente.conductor_id}`,
      );
      throw new ConflictException(
        'Esta licencia de conducción ya se encuentra registrada y vinculada a otra cuenta de conductor en la plataforma.',
      );
    }

    // 6. Validación de Categorías Aptas para Automóviles
    const { data: categoriasBD, error: errCat } = await this.admin
      .from('categorias_licencia')
      .select('id, codigo, nombre, es_apta_automovil');

    if (errCat || !categoriasBD || categoriasBD.length === 0) {
      this.logger.error(`Error al cargar catálogo de categorías: ${errCat?.message}`);
      throw new InternalServerErrorException('Error al consultar el catálogo de categorías de licencia.');
    }

    // Cruzar categorías extraídas con el catálogo
    const categoriasAutorizadas = categoriasBD.filter((cat) =>
      datosExtraidos.categorias.includes(cat.codigo.toUpperCase()),
    );

    const tieneAptaAutomovil = categoriasAutorizadas.some((cat) => cat.es_apta_automovil === true);

    if (!tieneAptaAutomovil) {
      const categoriasStr = datosExtraidos.categorias.join(', ') || 'ninguna identificada';
      this.logger.warn(
        `Conductor ${conductor.id} intentó registrar licencia con categorías no aptas para automóvil: ${categoriasStr}`,
      );
      throw new BadRequestException(
        `Tu licencia tiene categorías (${categoriasStr}) que no están autorizadas para conducir automóviles en el servicio de Lavacarti. Se requiere categoría B1, B2, B3, C1, C2 o C3.`,
      );
    }

    const fechaVencIso = fechaVenc.toISOString().split('T')[0];
    const fechaExpIso =
      datosExtraidos.fecha_expedicion && !isNaN(new Date(datosExtraidos.fecha_expedicion).getTime())
        ? new Date(datosExtraidos.fecha_expedicion).toISOString().split('T')[0]
        : null;

    // 7. Persistencia en Supabase
    // 7.1. Upsert en licencias_conduccion
    const { data: licenciaInsertada, error: errLic } = await this.admin
      .from('licencias_conduccion')
      .upsert(
        {
          conductor_id: conductor.id,
          numero_licencia: datosExtraidos.numero_licencia,
          fecha_expedicion: fechaExpIso,
          fecha_vencimiento: fechaVencIso,
          foto_frontal_url: datosExtraidos.foto_frontal_url || null,
          foto_reverso_url: datosExtraidos.foto_reverso_url || null,
          didit_session_id: sessionId,
          estado: 'pendiente',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'conductor_id' },
      )
      .select('id')
      .single();

    if (errLic || !licenciaInsertada) {
      if (
        (errLic as any)?.code === '23505' ||
        errLic?.message?.includes('duplicate key') ||
        errLic?.message?.includes('licencias_numero_unique')
      ) {
        throw new ConflictException(
          'Esta licencia de conducción ya se encuentra registrada y vinculada a otra cuenta de conductor en la plataforma.',
        );
      }
      this.logger.error(`Error al guardar licencia_conduccion: ${errLic?.message}`);
      throw new InternalServerErrorException('Error al almacenar los datos de la licencia de conducción.');
    }

    // 7.2. Guardar categorías en tabla intermedia licencia_categorias_autorizadas
    await this.admin
      .from('licencia_categorias_autorizadas')
      .delete()
      .eq('licencia_id', licenciaInsertada.id);

    const categoriasInsert = categoriasAutorizadas.map((cat) => ({
      licencia_id: licenciaInsertada.id,
      categoria_id: cat.id,
      fecha_vigencia_categoria:
        datosExtraidos.categoria_vigencias?.[cat.codigo.toUpperCase()] || fechaVencIso,
    }));

    const { error: errLicCat } = await this.admin
      .from('licencia_categorias_autorizadas')
      .insert(categoriasInsert);

    if (errLicCat) {
      this.logger.error(`Error al vincular categorías autorizadas: ${errLicCat.message}`);
    }

    // 7.3. Actualizar tabla conductores
    const { error: errUpdConductor } = await this.admin
      .from('conductores')
      .update({
        licencia_conduccion: datosExtraidos.numero_licencia,
        vencimiento_licencia: fechaVencIso,
        foto_licencia_url: datosExtraidos.foto_frontal_url || null,
        estado_verificacion: 'pendiente',
        estado_disponibilidad: 'inactivo',
      })
      .eq('id', conductor.id);

    if (errUpdConductor) {
      this.logger.error(`Error al actualizar conductor ${conductor.id}: ${errUpdConductor.message}`);
      throw new InternalServerErrorException('Error al actualizar el perfil del conductor.');
    }

    // 8. Desencadenador automático para orquestación concurrente de antecedentes (HU34: Policía, SIMIT, RUNT)
    const primerApellido =
      extraerPrimerApellido(conductor.apellido) ||
      (datosExtraidos.apellidos ? extraerPrimerApellido(datosExtraidos.apellidos) : '');

    if (this.orchestrator) {
      this.logger.log(
        `[HU34 TRIGGER] Licencia validada con éxito. Disparando orquestador concurrente (Policía, SIMIT, RUNT) para Conductor ID=${conductor.id}, Cédula=${conductor.cedula}.`,
      );
      this.orchestrator
        .orquestarVerificacionesConductor(
          conductor.id,
          conductor.cedula,
          primerApellido || 'CONDUCTOR',
          {
            nombre: `${conductor.nombre || ''} ${conductor.apellido || ''}`.trim(),
            email: user.email,
          },
        )
        .catch((err) => {
          this.logger.error(`Error en orquestación concurrente de verificaciones: ${err.message}`);
        });
    } else {
      // Fallback a triggers individuales si el orquestador no está inyectado
      this.logger.log(
        `[HU35 TRIGGER] Licencia validada con éxito. Encolando consulta automática SIMIT para Conductor ID=${conductor.id}, Cédula=${conductor.cedula}.`,
      );
      this.dispararConsultaSimit(conductor.id, conductor.cedula).catch((err) => {
        this.logger.error(`Error al disparar consulta SIMIT automática: ${err.message}`);
      });

      if (primerApellido) {
        this.logger.log(
          `[HU27 TRIGGER] Licencia validada con éxito. Encolando consulta automática RUNT Licencia para Conductor ID=${conductor.id}, Cédula=${conductor.cedula}, Primer Apellido=${primerApellido}.`,
        );
        this.dispararConsultaRuntLicencia(conductor.id, conductor.cedula, primerApellido).catch((err) => {
          this.logger.error(`Error al disparar consulta RUNT Licencia automática: ${err.message}`);
        });
      }
    }

    return {
      session_id: sessionId,
      resultado: 'aprobado',
      mensaje:
        'Licencia de conducción cargada y validada exitosamente. Tu perfil está en estado "Pendiente de verificación" a la espera de la consulta automática de antecedentes y SIMIT.',
      datos_licencia: {
        numero_licencia: datosExtraidos.numero_licencia,
        fecha_vencimiento: fechaVencIso,
        categorias: categoriasAutorizadas.map((c) => c.codigo),
        estado_verificacion: 'pendiente',
        estado_disponibilidad: 'inactivo',
      },
    };
  }

  /**
   * Valida la autenticidad del webhook de Didit mediante secreto configurado o firma HMAC-SHA256.
   */
  validarWebhookSignature(
    signatureHeader?: string,
    secretHeader?: string,
    rawPayload?: unknown,
  ): boolean {
    const configuredSecret = this.config.get<string>('DIDIT_WEBHOOK_SECRET');
    const esProduccion = this.config.get<string>('NODE_ENV') === 'production';

    if (!configuredSecret) {
      if (esProduccion) {
        this.logger.error(
          '[SEGURIDAD CRÍTICA] DIDIT_WEBHOOK_SECRET no configurado en entorno de producción. Rechazando webhook.',
        );
        return false;
      }
      this.logger.warn(
        'DIDIT_WEBHOOK_SECRET no configurado; webhook procesado sin verificación criptográfica en desarrollo.',
      );
      return true;
    }

    // 1. Verificación directa por header de token secreto
    if (secretHeader && secretHeader === configuredSecret) {
      return true;
    }

    // 2. Verificación por firma criptográfica HMAC-SHA256 (x-didit-signature o x-signature)
    if (signatureHeader) {
      const payloadStr = typeof rawPayload === 'string' ? rawPayload : JSON.stringify(rawPayload);
      const hmac = crypto.createHmac('sha256', configuredSecret);
      const digest = hmac.update(payloadStr).digest('hex');
      const cleanSignature = signatureHeader.replace(/^sha256=/, '').trim();

      try {
        const sigBuf = Buffer.from(cleanSignature, 'hex');
        const digBuf = Buffer.from(digest, 'hex');
        if (sigBuf.length === digBuf.length && crypto.timingSafeEqual(sigBuf, digBuf)) {
          return true;
        }
      } catch {
        return false;
      }
    }

    return false;
  }

  /**
   * Manejador de Webhook asíncrono enviado por Didit cuando la verificación concluye.
   */
  async procesarWebhookDidit(
    payload: any,
    signature?: string,
    secretToken?: string,
  ): Promise<{ received: boolean }> {
    if (!this.validarWebhookSignature(signature, secretToken, payload)) {
      this.logger.error('[SEGURIDAD] Rechazado webhook de Didit con firma o secreto no válido.');
      throw new UnauthorizedException('Firma o secreto de webhook de Didit inválido.');
    }

    const sessionId = payload?.session_id || payload?.id;
    const vendorData = payload?.vendor_data;

    this.logger.log(`Recibido webhook de Didit Licencia para sesión ${sessionId}, vendor_data: ${vendorData}`);

    if (!sessionId || !vendorData) {
      this.logger.warn('Webhook de Didit recibido sin session_id o vendor_data');
      return { received: true };
    }

    try {
      const mockAuthUser: AuthUser = {
        id: vendorData,
        email: '',
        role: 'conductor',
      };
      await this.procesarResultadoLicencia(mockAuthUser, sessionId);
    } catch (error) {
      this.logger.warn(`Error procesando webhook de Didit Licencia para sesión ${sessionId}: ${error}`);
    }

    return { received: true };
  }

  /**
   * Consulta el detalle completo de la licencia del conductor autenticado,
   * incluyendo categorías autorizadas y estados de verificación y disponibilidad.
   */
  async consultarDetalleLicencia(user: AuthUser) {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores tienen licencia de conducción.');
    }

    const { data: conductor, error: errConductor } = await this.admin
      .from('conductores')
      .select(
        'id, user_id, cedula, licencia_conduccion, vencimiento_licencia, foto_licencia_url, estado_verificacion, estado_disponibilidad',
      )
      .eq('user_id', user.id)
      .maybeSingle();

    if (errConductor || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    const { data: licencia } = await this.admin
      .from('licencias_conduccion')
      .select(
        'id, conductor_id, numero_licencia, fecha_expedicion, fecha_vencimiento, foto_frontal_url, foto_reverso_url, estado, motivo_rechazo, runt_verificado, runt_resultado, runt_consultado_at, runt_detalle, created_at, updated_at',
      )
      .eq('conductor_id', conductor.id)
      .maybeSingle();

    let categorias: Array<{
      codigo: string;
      nombre: string;
      servicio: string;
      es_apta_automovil: boolean;
      fecha_vigencia_categoria?: string;
    }> = [];

    if (licencia?.id) {
      const { data: catRows } = await this.admin
        .from('licencia_categorias_autorizadas')
        .select('categoria_id, fecha_vigencia_categoria')
        .eq('licencia_id', licencia.id);

      if (catRows && catRows.length > 0) {
        const catIds = catRows.map((r) => r.categoria_id);
        const { data: catCatalog } = await this.admin
          .from('categorias_licencia')
          .select('id, codigo, nombre, servicio, es_apta_automovil')
          .in('id', catIds);

        if (catCatalog) {
          categorias = catCatalog.map((c) => {
            const row = catRows.find((r) => r.categoria_id === c.id);
            return {
              codigo: c.codigo,
              nombre: c.nombre,
              servicio: c.servicio,
              es_apta_automovil: c.es_apta_automovil,
              fecha_vigencia_categoria: row?.fecha_vigencia_categoria,
            };
          });
        }
      }
    }

    return {
      conductor_id: conductor.id,
      cedula: conductor.cedula,
      estado_verificacion: licencia
        ? conductor.estado_verificacion || 'pendiente'
        : 'sin_registrar',
      estado_disponibilidad: conductor.estado_disponibilidad || 'inactivo',
      licencia: licencia
        ? {
            ...licencia,
            categorias,
          }
        : null,
    };
  }

  /**
   * Extrae de forma robusta los datos de licencia de los diversos formatos de Didit v3.
   */
  private extraerDatosLicencia(decisionData: DiditSessionDecisionResponse): LicenciaExtraidaData {
    const d = decisionData as any;
    const idVerif = (Array.isArray(d.id_verifications) ? d.id_verifications[0] : (d.id_verification || {})) || {};
    const extraFields = idVerif.extra_fields || {};

    const ext = {
      ...extraFields,
      ...idVerif,
      ...d.user_details,
      ...d.ocr,
      ...d.features?.ocr,
      ...d.extracted_data,
      ...d.data,
      ...d,
    };

    const numeroLicencia = (
      idVerif.document_number ||
      ext.license_number ||
      ext.numero_licencia ||
      ext.driving_license_number ||
      ext.personal_number ||
      ext.document_number ||
      ext.id_number ||
      ext.document_id ||
      ''
    ).toString().trim();

    const tipoDocumento = (
      idVerif.document_type ||
      ext.document_type ||
      d.document_type ||
      ''
    ).toString().trim();

    const paisEmisor = (
      idVerif.issuing_state ||
      ext.issuing_state ||
      idVerif.issuing_country ||
      ext.issuing_country ||
      idVerif.country ||
      ext.country ||
      ''
    ).toString().toUpperCase().trim();

    const paisEmisorNombre = (
      idVerif.issuing_state_name ||
      ext.issuing_state_name ||
      ''
    ).toString().trim();

    const categoriaVigencias: Record<string, string> = {};
    const categoriasDetectadas = new Set<string>();

    // 1. Escanear extra_fields (específico para licencias de conducción de Colombia en Didit)
    // Didit genera campos como: dl_class_code_b1_to: "2033-03-13", dl_class_code_a2_notes, etc.
    if (extraFields && typeof extraFields === 'object') {
      for (const [key, val] of Object.entries(extraFields)) {
        const matchTo = key.match(/dl_class_code_([a-c][1-3])_to/i);
        if (matchTo && val) {
          const cat = matchTo[1].toUpperCase();
          categoriasDetectadas.add(cat);
          categoriaVigencias[cat] = String(val).trim();
        }
        const matchCode = key.match(/dl_class_code_([a-c][1-3])/i);
        if (matchCode) {
          categoriasDetectadas.add(matchCode[1].toUpperCase());
        }
      }
    }

    // 2. Extraer categorías buscando en campos estándar de Didit
    const rawCategoriesField =
      ext.categories ||
      ext.category ||
      ext.vehicle_categories ||
      ext.driving_privileges ||
      ext.endorsements ||
      ext.clase ||
      ext.categoria;

    const otrasCategorias = extraerCategoriasDeTexto(rawCategoriesField);
    for (const c of otrasCategorias) {
      categoriasDetectadas.add(c);
    }

    // Si aún no hay categorías, buscar en todo el objeto OCR
    if (categoriasDetectadas.size === 0) {
      const ocrCategorias = extraerCategoriasDeTexto(ext);
      for (const c of ocrCategorias) {
        categoriasDetectadas.add(c);
      }
    }

    // 3. Resolver fecha de vencimiento
    let fechaVencimiento = (
      idVerif.date_of_expiry ||
      idVerif.expiration_date ||
      ext.expiration_date ||
      ext.date_of_expiry ||
      ext.expiry_date ||
      ext.fecha_vencimiento ||
      ext.vencimiento ||
      ''
    ).toString().trim();

    // En Colombia las licencias tienen vencimiento por cada categoría (dl_class_code_<cat>_to)
    if (!fechaVencimiento && Object.keys(categoriaVigencias).length > 0) {
      // Prioridad a categorías de autos
      const autoPrioridad = ['C3', 'C2', 'C1', 'B3', 'B2', 'B1'];
      for (const cat of autoPrioridad) {
        if (categoriaVigencias[cat]) {
          fechaVencimiento = categoriaVigencias[cat];
          break;
        }
      }
      if (!fechaVencimiento) {
        const fechas = Object.values(categoriaVigencias).sort();
        fechaVencimiento = fechas[fechas.length - 1];
      }
    }

    // 4. Resolver fecha de expedición
    let fechaExpedicion = (
      idVerif.date_of_issue ||
      ext.issue_date ||
      ext.date_of_issue ||
      ext.fecha_expedicion ||
      ''
    ).toString().trim();

    if (!fechaExpedicion && extraFields && typeof extraFields === 'object') {
      for (const [key, val] of Object.entries(extraFields)) {
        if (/dl_class_code_.*_from/i.test(key) && val) {
          fechaExpedicion = String(val).trim();
          break;
        }
      }
    }

    const fotoFrontal = (
      idVerif.front_image ||
      idVerif.document_front_image ||
      d.document_images?.front ||
      ext.front_image ||
      ext.document_front_image ||
      ext.foto_frontal ||
      ''
    ).toString().trim();

    const fotoReverso = (
      idVerif.back_image ||
      idVerif.document_back_image ||
      d.document_images?.back ||
      ext.back_image ||
      ext.document_back_image ||
      ext.foto_reverso ||
      ''
    ).toString().trim();

    return {
      numero_licencia: numeroLicencia,
      fecha_expedicion: fechaExpedicion || undefined,
      fecha_vencimiento: fechaVencimiento,
      categorias: Array.from(categoriasDetectadas),
      categoria_vigencias: categoriaVigencias,
      foto_frontal_url: fotoFrontal || undefined,
      foto_reverso_url: fotoReverso || undefined,
      tipo_documento: tipoDocumento || undefined,
      pais_emisor: paisEmisor || undefined,
      pais_emisor_nombre: paisEmisorNombre || undefined,
    };
  }

  /**
   * Actualiza el estado de disponibilidad del conductor ('disponible' | 'inactivo').
   * Bloquea estrictamente si el conductor no tiene su licencia en estado 'aprobado'.
   */
  async actualizarDisponibilidad(
    user: AuthUser,
    enLinea: boolean,
  ): Promise<{ success: boolean; estado_disponibilidad: string }> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores pueden gestionar su estado de disponibilidad.');
    }

    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id, user_id, estado_verificacion, estado_disponibilidad')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    const estaVerificado =
      conductor.estado_verificacion === 'verificado' ||
      conductor.estado_verificacion === 'aprobado';

    if (enLinea && !estaVerificado) {
      throw new ForbiddenException(
        `No puedes ponerte en línea: tu perfil de conductor no está verificado (estado actual: ${conductor.estado_verificacion}).`,
      );
    }

    if (enLinea) {
      const { data: datosBancarios } = await this.admin
        .from('datos_bancarios')
        .select('id, estado_verificacion, certificacion_bancaria_path')
        .eq('usuario_id', user.id)
        .maybeSingle();

      if (!datosBancarios || datosBancarios.estado_verificacion !== 'aprobado' || !datosBancarios.certificacion_bancaria_path) {
        if (!datosBancarios || datosBancarios.estado_verificacion === 'sin_registrar') {
          throw new ForbiddenException(
            'No puedes ponerte en línea: debes registrar tus datos bancarios y certificación para recibir la liquidación de tus servicios.',
          );
        }
        if (datosBancarios.estado_verificacion === 'pendiente') {
          throw new ForbiddenException(
            'No puedes ponerte en línea: tus datos bancarios están pendientes de aprobación por el administrador.',
          );
        }
        throw new ForbiddenException(
          'No puedes ponerte en línea: debes adjuntar la certificación bancaria en formato PDF y esperar la aprobación del administrador.',
        );
      }

      // HU44 · RF-15: foto de perfil obligatoria (detrás del interruptor FOTO_CONDUCTOR_OBLIGATORIA; apagado = no hace nada).
      await this.fotoConductor?.exigirParaPonerseEnLinea(user.id);
    }

    if (!enLinea) {
      const { data: serviciosActivos, error: errorServicios } = await this.admin
        .from('servicios')
        .select('id, estado')
        .eq('conductor_id', conductor.id)
        .in('estado', [
          'conductor_asignado',
          'en_camino_recogida',
          'inspeccion_inicial',
          'en_camino_lavadero',
          'en_lavadero',
          'lavado_en_proceso',
          'lavado_terminado',
          'en_camino_regreso',
        ])
        .limit(1);

      if (!errorServicios && serviciosActivos && serviciosActivos.length > 0) {
        throw new ConflictException(
          'No puedes pausar tu disponibilidad ni desactivar el GPS mientras tengas un servicio en curso.',
        );
      }
    }

    const nuevoEstado = enLinea ? 'disponible' : 'inactivo';

    const { error: updateError } = await this.admin
      .from('conductores')
      .update({ estado_disponibilidad: nuevoEstado })
      .eq('user_id', user.id);

    if (updateError) {
      this.logger.error(`Error actualizando disponibilidad para user ${user.id}: ${updateError.message}`);
      throw new InternalServerErrorException('No se pudo actualizar el estado de disponibilidad.');
    }

    this.logger.log(`Conductor ${conductor.id} (user ${user.id}) actualizó disponibilidad a ${nuevoEstado}`);
    return { success: true, estado_disponibilidad: nuevoEstado };
  }

  /**
   * Consulta el servicio activo asignado al conductor autenticado (HU11).
   */
  async obtenerServicioActivo(user: AuthUser): Promise<{
    conductor_id: string;
    estado_disponibilidad: string;
    servicio: {
      id: string;
      cliente_id: string;
      vehiculo_id: string;
      tipo_lavado_id: string;
      estado: string;
      direccion_recogida: string;
      latitud_recogida: number;
      longitud_recogida: number;
      direccion_entrega: string;
      latitud_entrega: number;
      longitud_entrega: number;
      fecha_hora_recogida: string;
      indicaciones_acceso?: string | null;
      notas?: string | null;
      created_at: string;
      precio?: number;
      lavadero_id?: string | null;
      vehiculos?: { placa?: string; marca?: string; linea?: string } | { placa?: string; marca?: string; linea?: string }[] | null;
      tipos_lavado?: { nombre?: string } | { nombre?: string }[] | null;
      clientes?: { nombre?: string; apellido?: string } | { nombre?: string; apellido?: string }[] | null;
      lavaderos?: { nombre?: string; direccion?: string } | { nombre?: string; direccion?: string }[] | null;
    } | null;
  }> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores pueden consultar su servicio activo.');
    }

    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id, user_id, estado_verificacion, estado_disponibilidad')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    const { data: servicio, error: errorServicio } = await this.admin
      .from('servicios')
      .select(
        'id, cliente_id, vehiculo_id, tipo_lavado_id, lavadero_id, estado, direccion_recogida, latitud_recogida, longitud_recogida, fecha_hora_recogida, indicaciones_acceso, notas, created_at, precio, vehiculos(placa, marca, linea), tipos_lavado(nombre), clientes(nombre, apellido), lavaderos(nombre, direccion), liquidaciones_servicio(monto_total, porcentaje_conductor, monto_neto_conductor, estado_pago_conductor)',
      )
      .eq('conductor_id', conductor.id)
      .in('estado', [
        'conductor_asignado',
        'en_camino_recogida',
        'inspeccion_inicial',
        'en_camino_lavadero',
        'en_lavadero',
        'lavado_en_proceso',
        'lavado_terminado',
        'en_camino_regreso',
      ])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (errorServicio) {
      this.logger.error(`Error consultando servicio activo para conductor ${conductor.id}: ${errorServicio.message}`);
    }

    return {
      conductor_id: conductor.id,
      estado_disponibilidad: conductor.estado_disponibilidad,
      servicio: (servicio as any) ?? null,
    };
  }

  /**
   * Historial del conductor autenticado: servicios entregados, finalizados o cancelados.
   */
  async obtenerHistorialServicios(user: AuthUser): Promise<{ servicios: any[] }> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores pueden consultar su historial.');
    }

    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    const { data, error: errorServicios } = await this.admin
      .from('servicios')
      .select(
        'id, cliente_id, vehiculo_id, tipo_lavado_id, lavadero_id, estado, direccion_recogida, latitud_recogida, longitud_recogida, fecha_hora_recogida, indicaciones_acceso, notas, created_at, precio, vehiculos(placa, marca, linea), tipos_lavado(nombre), clientes(nombre, apellido), lavaderos(nombre, direccion), liquidaciones_servicio(monto_total, porcentaje_conductor, monto_neto_conductor, estado_pago_conductor)',
      )
      .eq('conductor_id', conductor.id)
      .in('estado', ['vehiculo_entregado', 'servicio_finalizado', 'cancelado'])
      .order('created_at', { ascending: false })
      .limit(50);

    if (errorServicios) {
      this.logger.error(`Error consultando historial del conductor ${conductor.id}: ${errorServicios.message}`);
      throw new InternalServerErrorException('No se pudo consultar el historial de servicios.');
    }

    return { servicios: data ?? [] };
  }

  /**
   * Registra una traza de geolocalización en la tabla `ubicaciones_conductor` (HU11).
   */
  async registrarUbicacion(
    user: AuthUser,
    dto: { latitud: number; longitud: number; servicio_id?: string },
  ): Promise<{
    success: boolean;
    data: any;
    desvioDetectado?: boolean;
    advertencia?: string | null;
  }> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los conductores pueden registrar coordenadas GPS.');
    }

    const { data: conductor, error: errCond } = await this.admin
      .from('conductores')
      .select('id, user_id, estado_verificacion, estado_disponibilidad')
      .eq('user_id', user.id)
      .maybeSingle();

    if (errCond || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    // 0. Verificación de Seguridad: Cobertura geográfica válida (Área metropolitana / Caldas)
    const lat = Number(dto.latitud);
    const lng = Number(dto.longitud);
    const esCoordenadaValida =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= 4.90 &&
      lat <= 5.25 &&
      lng >= -75.70 &&
      lng <= -75.30;

    if (!esCoordenadaValida) {
      throw new BadRequestException(
        'Las coordenadas GPS se encuentran fuera del área metropolitana y zona operativa autorizada.',
      );
    }

    // 1. Verificación de Seguridad: Cuenta de conductor verificada o aprobada
    const estaVerificado =
      conductor.estado_verificacion === 'verificado' ||
      conductor.estado_verificacion === 'aprobado';
    if (!estaVerificado) {
      throw new ForbiddenException(
        `Tu cuenta de conductor no está verificada (estado actual: ${conductor.estado_verificacion}).`,
      );
    }

    // 2. Verificación de Seguridad: Disponibilidad activa o servicio en curso
    const activo = await this.obtenerServicioActivo(user);
    const tieneServicioEnCurso = Boolean(activo.servicio?.id);

    if (conductor.estado_disponibilidad !== 'disponible' && !tieneServicioEnCurso) {
      throw new ForbiddenException(
        'No puedes registrar ubicación GPS mientras estés fuera de línea o inactivo.',
      );
    }

    // 3. Rate limiting / Throttling en memoria y Anti-Spoofing cinemático (anti-teleportación)
    const ahora = Date.now();
    const prev = this.ultimaTelemetriaPorConductor.get(conductor.id);

    if (prev) {
      const dtMs = ahora - prev.timestamp;
      if (dtMs < this.INTERVALO_MIN_TELEMETRIA_MS) {
        return { success: true, data: { throttled: true } };
      }

      // Detección de saltos imposibles en menos de 60 segundos
      if (dtMs < 60_000 && dtMs >= 1_000) {
        const distanciaMetros = this.calcularDistanciaHaversineMetros(
          prev.latitud,
          prev.longitud,
          lat,
          lng,
        );
        const segundos = dtMs / 1000;
        const velocidadKmh = (distanciaMetros / segundos) * 3.6;

        // Máximo permitido en área urbana: 160 km/h o saltos de más de 1.5 km en menos de 10 segundos
        if (velocidadKmh > 160 && distanciaMetros > 800) {
          this.logger.warn(
            `[ALERTA SEGURIDAD GPS] Conductor [${conductor.id}] reportó salto anómalo: ` +
              `${Math.round(distanciaMetros)}m en ${segundos.toFixed(1)}s (~${Math.round(velocidadKmh)} km/h). Rechazando telemetría falsa.`,
          );
          throw new BadRequestException(
            'Telemetría GPS anómala o inconsistente (salto excesivo de posición detectado).',
          );
        }
      }
    }

    this.ultimaTelemetriaPorConductor.set(conductor.id, {
      timestamp: ahora,
      latitud: lat,
      longitud: lng,
    });

    // 4. Mitigación IDOR: Validar que el servicio_id pertenezca al conductor autenticado
    let servicioId: string | undefined = undefined;
    let servInfo: any = null;
    if (dto.servicio_id) {
      if (activo.servicio?.id === dto.servicio_id) {
        servicioId = dto.servicio_id;
        servInfo = activo.servicio;
      } else {
        const { data: servVerif } = await this.admin
          .from('servicios')
          .select('id, estado, latitud_recogida, longitud_recogida, lavadero_id')
          .eq('id', dto.servicio_id)
          .eq('conductor_id', conductor.id)
          .maybeSingle();

        if (!servVerif) {
          throw new ForbiddenException(
            'El servicio especificado no corresponde al conductor autenticado.',
          );
        }
        // HU29: un servicio suyo que ya no está en curso (p. ej. el cliente lo canceló y el panel aún no se enteró) se
        // ignora: la posición se guarda sin servicio y sin error, para no ligar la ubicación a un servicio cancelado.
        if (ESTADOS_EN_CURSO_CONDUCTOR.includes(String(servVerif.estado))) {
          servicioId = servVerif.id;
          servInfo = servVerif;
        }
      }
    } else if (activo.servicio?.id) {
      servicioId = activo.servicio.id;
      servInfo = activo.servicio;
    }

    // 5. Comparar ubicación en tiempo real con la dirección y destino del viaje (HU11 / HU12)
    let desvioDetectado = false;
    let advertenciaDesvio: string | null = null;

    if (servInfo) {
      try {
        const estado = servInfo.estado;
          let origLat: number | null = null;
          let origLng: number | null = null;
          let destLat: number | null = null;
          let destLng: number | null = null;

          if (estado === 'en_camino_lavadero') {
            // Traslado del vehículo desde el punto de recogida hacia el lavadero aliado
            origLat = Number(servInfo.latitud_recogida);
            origLng = Number(servInfo.longitud_recogida);
            if (servInfo.lavadero_id) {
              const { data: lav } = await this.admin
                .from('lavaderos')
                .select('latitud, longitud')
                .eq('id', servInfo.lavadero_id)
                .maybeSingle();
              if (lav?.latitud && lav?.longitud) {
                destLat = Number(lav.latitud);
                destLng = Number(lav.longitud);
              }
            }
          } else if (estado === 'en_camino_regreso') {
            // Retorno del vehículo desde el lavadero aliado hacia el cliente
            destLat = Number(servInfo.latitud_recogida);
            destLng = Number(servInfo.longitud_recogida);
            if (servInfo.lavadero_id) {
              const { data: lav } = await this.admin
                .from('lavaderos')
                .select('latitud, longitud')
                .eq('id', servInfo.lavadero_id)
                .maybeSingle();
              if (lav?.latitud && lav?.longitud) {
                origLat = Number(lav.latitud);
                origLng = Number(lav.longitud);
              }
            }
          }

          if ((estado === 'en_camino_lavadero' || estado === 'en_camino_regreso') && origLat && origLng && destLat && destLng) {
            // Holgura en carretera de ~2.4 km (0.022 grados)
            const margenSeguro = 0.022;
            const minLat = Math.min(origLat, destLat) - margenSeguro;
            const maxLat = Math.max(origLat, destLat) + margenSeguro;
            const minLng = Math.min(origLng, destLng) - margenSeguro;
            const maxLng = Math.max(origLng, destLng) + margenSeguro;

            const fueraDeCorredor = lat < minLat || lat > maxLat || lng < minLng || lng > maxLng;
            if (fueraDeCorredor) {
              desvioDetectado = true;
              advertenciaDesvio = 'Atención: Posible desvío detectado fuera de la ruta autorizada hacia el destino.';
              this.logger.warn(
                `[SEGURIDAD - DESVÍO DE RUTA] Conductor [${conductor.id}] para servicio [${servicioId}] se desvía del corredor (${lat}, ${lng}).`,
              );
            }
          }
        } catch (err: unknown) {
          this.logger.error(`Error verificando corredor de ruta: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

    const payload: Record<string, any> = {
      conductor_id: conductor.id,
      latitud: lat,
      longitud: lng,
    };
    if (servicioId) {
      payload.servicio_id = servicioId;
    }

    const { data, error } = await this.admin
      .from('ubicaciones_conductor')
      .insert(payload)
      .select()
      .maybeSingle();

    if (error) {
      this.logger.warn(`No se pudo persistir en ubicaciones_conductor: ${error.message}`);
      return { success: false, data: null };
    }

    return {
      success: true,
      data,
      desvioDetectado,
      advertencia: advertenciaDesvio,
    };
  }

  private calcularDistanciaHaversineMetros(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) *
      Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  /**
   * Dispara la consulta automática en el microservicio SIMIT (HU35).
   * Envía POST a {RUNT_SERVICE_URL}/simit/consultar con { conductor_id, cedula }.
   */
  async dispararConsultaSimit(conductorId: string, cedula: string): Promise<any> {
    const runtServiceUrl = this.config
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    const targetUrl = `${runtServiceUrl}/simit/consultar`;

    this.logger.log(
      `[SIMIT TRIGGER] Disparando consulta automática SIMIT para Conductor ID=${conductorId}, Cédula=${cedula} en ${targetUrl}`,
    );

    try {
      const runtApiKey = this.config.get<string>(
        'RUNT_SERVICE_API_KEY',
        'lavacarti-internal-secret-key-2026',
      );
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': runtApiKey,
        },
        body: JSON.stringify({
          conductor_id: conductorId,
          cedula: cedula,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        this.logger.error(
          `[SIMIT TRIGGER] Microservicio SIMIT respondió con error ${response.status}: ${errText}`,
        );
        return null;
      }

      const data = await response.json();
      this.logger.log(
        `[SIMIT TRIGGER] Consulta SIMIT encolada exitosamente: JobId=${data.job_id}, Estado=${data.estado}`,
      );
      return data;
    } catch (error) {
      this.logger.error(
        `[SIMIT TRIGGER] Excepción al contactar microservicio SIMIT (${targetUrl}): ${(error as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Dispara manualmente la consulta SIMIT utilizando el token de sesión del usuario autenticado.
   * Rate limited por conductor: Máximo 3 consultas cada 15 minutos (RNF-05).
   */
  async dispararSimitConductorAutenticado(user: AuthUser): Promise<any> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException('Solo los usuarios con rol conductor pueden solicitar la consulta SIMIT.');
    }

    // Rate Limiting por conductor (Máximo 3 intentos de consulta SIMIT cada 15 minutos)
    const ahora = Date.now();
    const timestamps = (this.intentosSimitPorUsuario.get(user.id) || []).filter(
      (t) => ahora - t < this.VENTANA_INTENTOS_MS,
    );

    if (timestamps.length >= 3) {
      this.logger.warn(`Límite de solicitudes SIMIT superado para usuario ${user.id}`);
      throw new HttpException(
        'Has superado el límite de solicitudes de consulta SIMIT (máximo 3 cada 15 minutos). Por favor intenta más tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id, user_id, cedula, estado_verificacion')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    if (!conductor.cedula) {
      throw new BadRequestException('El conductor no tiene cédula registrada.');
    }

    const resultadoTrigger = await this.dispararConsultaSimit(conductor.id, conductor.cedula);
    if (!resultadoTrigger) {
      throw new InternalServerErrorException('No se pudo establecer conexión con el servicio SIMIT.');
    }

    // Registrar intento exitoso
    timestamps.push(ahora);
    this.intentosSimitPorUsuario.set(user.id, timestamps);

    return {
      success: true,
      mensaje: 'Consulta SIMIT disparada exitosamente.',
      conductor_id: conductor.id,
      cedula: conductor.cedula,
      simit_job: resultadoTrigger,
    };
  }

  /**
   * Dispara la consulta automática en el microservicio RUNT para verificación de Licencia (HU27).
   * Envía POST a {RUNT_SERVICE_URL}/runt-licencia/consultar con { conductor_id, cedula, primer_apellido }.
   */
  async dispararConsultaRuntLicencia(
    conductorId: string,
    cedula: string,
    primerApellido: string,
  ): Promise<any> {
    const runtServiceUrl = this.config
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    const targetUrl = `${runtServiceUrl}/runt-licencia/consultar`;

    this.logger.log(
      `[RUNT LICENCIA TRIGGER] Disparando consulta automática RUNT Licencia para Conductor ID=${conductorId}, Cédula=${cedula}, Apellido=${primerApellido} en ${targetUrl}`,
    );

    try {
      const runtApiKey = this.config.get<string>(
        'RUNT_SERVICE_API_KEY',
        'lavacarti-internal-secret-key-2026',
      );
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': runtApiKey,
        },
        body: JSON.stringify({
          conductor_id: conductorId,
          cedula: cedula,
          primer_apellido: primerApellido,
          tipo_documento: 'C',
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        this.logger.error(
          `[RUNT LICENCIA TRIGGER] Microservicio RUNT Licencia respondió con error ${response.status}: ${errText}`,
        );
        return null;
      }

      const data = await response.json();
      this.logger.log(
        `[RUNT LICENCIA TRIGGER] Consulta RUNT Licencia encolada exitosamente: JobId=${data.job_id}, Estado=${data.estado}`,
      );
      return data;
    } catch (error) {
      this.logger.error(
        `[RUNT LICENCIA TRIGGER] Excepción al contactar microservicio RUNT Licencia (${targetUrl}): ${(error as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Dispara manualmente la consulta RUNT Licencia utilizando el token de sesión del usuario autenticado.
   * Rate limited por conductor en base de datos: Máximo 3 consultas cada 15 minutos (RNF-05).
   */
  async dispararRuntConductorAutenticado(user: AuthUser): Promise<any> {
    if (user.role !== 'conductor') {
      throw new ForbiddenException(
        'Solo los usuarios con rol conductor pueden solicitar la consulta RUNT de licencia.',
      );
    }

    const { data: conductor, error } = await this.admin
      .from('conductores')
      .select('id, user_id, cedula, apellido, estado_verificacion')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !conductor) {
      throw new ForbiddenException('Perfil de conductor no encontrado.');
    }

    // Rate Limiting persistente por conductor en base de datos (RNF-05: Máximo 3 consultas RUNT cada 15 minutos)
    const hace15Minutos = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count, error: errCount } = await this.admin
      .from('verificaciones_conductor')
      .select('id', { count: 'exact', head: true })
      .eq('conductor_id', conductor.id)
      .eq('fuente', 'runt')
      .gte('consultado_at', hace15Minutos);

    if (!errCount && count !== null && count >= 3) {
      this.logger.warn(
        `Límite de solicitudes RUNT Licencia superado para conductor ${conductor.id} (${count} intentos en 15 min)`,
      );
      throw new HttpException(
        'Has superado el límite de solicitudes de consulta RUNT Licencia (máximo 3 cada 15 minutos). Por favor intenta más tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!conductor.cedula) {
      throw new BadRequestException('El conductor no tiene cédula registrada.');
    }

    const primerApellido = extraerPrimerApellido(conductor.apellido);
    if (!primerApellido) {
      throw new BadRequestException(
        'El conductor no tiene registrado un apellido válido para consultar el portal del RUNT.',
      );
    }

    const resultadoTrigger = await this.dispararConsultaRuntLicencia(
      conductor.id,
      conductor.cedula,
      primerApellido,
    );
    if (!resultadoTrigger) {
      throw new InternalServerErrorException(
        'No se pudo establecer conexión con el servicio de verificación RUNT Licencias.',
      );
    }

    return {
      success: true,
      mensaje: 'Consulta RUNT Licencia disparada exitosamente.',
      conductor_id: conductor.id,
      cedula: conductor.cedula,
      primer_apellido: primerApellido,
      runt_job: resultadoTrigger,
    };
  }
}

