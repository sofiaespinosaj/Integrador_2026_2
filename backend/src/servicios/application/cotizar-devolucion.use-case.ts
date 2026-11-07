import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  MSG_NO_ENCONTRADO,
  MSG_SIN_PERFIL,
} from './acciones-servicio.js';
import {
  MSG_SERVICIO_NO_PAGADO,
  type CotizacionDevolucion,
  type DatosPrecargadosCliente,
} from '../domain/devolucion.js';
import { Reloj } from '../domain/reloj.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';

const SIN_SESION = { autoRefreshToken: false, persistSession: false };

@Injectable()
export class CotizarDevolucionUseCase {
  private readonly logger = new Logger(CotizarDevolucionUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly servicios: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, { auth: SIN_SESION });
  }

  async execute(userId: string, servicioId: string): Promise<CotizacionDevolucion> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const { data: servicio, error: errSvc } = await this.admin
      .from('servicios')
      .select('id, cliente_id, estado, estado_pago, precio, fecha_hora_recogida')
      .eq('id', servicioId)
      .maybeSingle();

    if (errSvc || !servicio) {
      throw new NotFoundException(MSG_NO_ENCONTRADO);
    }

    if (servicio.cliente_id !== cliente.id) {
      throw new NotFoundException(MSG_NO_ENCONTRADO);
    }

    // 1. Validación Fail-Closed estricta del pago previo (HU21 / HU42)
    if (servicio.estado_pago !== 'pagado' && servicio.estado_pago !== 'reembolsado') {
      throw new ConflictException(MSG_SERVICIO_NO_PAGADO);
    }

    // 2. Consulta dinámica de parámetros de cancelación (Desacoplado y configurable en BD)
    const { data: params } = await this.admin
      .from('parametros_cancelacion')
      .select('umbral_minutos, porcentaje_penalizacion_tardia')
      .maybeSingle();

    const umbralMinutos = params?.umbral_minutos ?? 120;
    const porcentajePenalizacionBD = Number(params?.porcentaje_penalizacion_tardia ?? 15.0);

    const ahora = new Date(this.reloj.ahora()).getTime();
    const recogida = new Date(servicio.fecha_hora_recogida).getTime();
    const diferenciaMs = recogida - ahora;
    const minutosRestantes = Math.max(0, Math.floor(diferenciaMs / 60_000));

    const montoPagado = Number(servicio.precio ?? 0);
    const esCancelacionTardia = minutosRestantes <= umbralMinutos;

    let porcentajePenalizacion = 0;
    let montoPenalizacion = 0;
    let montoADevolver = montoPagado;
    let politicaTexto =
      'Cancelación anticipada (> 2 horas antes): Tienes derecho a la devolución del 100% del dinero pagado.';

    if (esCancelacionTardia) {
      porcentajePenalizacion = porcentajePenalizacionBD;
      montoPenalizacion = Math.round((montoPagado * porcentajePenalizacion) / 100);
      montoADevolver = Math.max(0, montoPagado - montoPenalizacion);
      politicaTexto = `Cancelación tardía (≤ ${Math.round(umbralMinutos / 60)} horas antes): Se aplicará una penalización del ${porcentajePenalizacion}% sobre el valor abonado.`;
    }

    // 3. Precarga de identidad oficial del cliente y cuenta previa (HU40)
    const { data: clientePerfil } = await this.admin
      .from('clientes')
      .select('nombre, apellido, cedula')
      .eq('id', cliente.id)
      .maybeSingle();

    const { data: authUser } = await this.admin.auth.admin.getUserById(userId);
    const meta = (authUser?.user?.user_metadata ?? {}) as Record<string, any>;

    const titularNombre = (
      [clientePerfil?.nombre, clientePerfil?.apellido].filter(Boolean).join(' ').trim() ||
      [meta.names, meta.lastNames].filter(Boolean).join(' ').trim() ||
      meta.full_name ||
      meta.name ||
      ''
    ).trim();

    const numeroDocumento = (
      clientePerfil?.cedula?.trim() ||
      meta.documentNumber?.trim() ||
      meta.cedula?.trim() ||
      ''
    ).trim();

    const tipoDocumento = String(meta.tipo_documento || meta.documentType || 'CC').toUpperCase();
    const emailOficial = authUser?.user?.email || meta.email || '';

    const { data: cuentaPrevia } = await this.admin
      .from('datos_bancarios')
      .select('banco, tipo_cuenta, numero_cuenta_mascara')
      .eq('usuario_id', userId)
      .maybeSingle();

    const datosPrecargados: DatosPrecargadosCliente = {
      titularNombre,
      tipoDocumento,
      numeroDocumento,
      correoNotificacion: emailOficial,
      tieneCuentaPrevia: Boolean(cuentaPrevia?.numero_cuenta_mascara),
      banco: cuentaPrevia?.banco,
      tipoCuenta: cuentaPrevia?.tipo_cuenta,
      numeroCuentaMascara: cuentaPrevia?.numero_cuenta_mascara,
    };

    return {
      servicioId,
      montoPagado,
      montoAbonado: montoPagado,
      esCancelacionTardia,
      porcentajePenalizacion,
      montoPenalizacion,
      montoADevolver,
      minutosRestantes,
      umbralMinutos,
      politicaTexto,
      datosPrecargados,
    };
  }
}
