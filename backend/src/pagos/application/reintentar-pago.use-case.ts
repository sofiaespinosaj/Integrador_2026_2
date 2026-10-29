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
import { PagosRepositorio } from '../domain/pago.js';
import {
  MegapagosClient,
  type TipoDocumentoPSE,
  type TipoPersonaPSE,
} from '../infrastructure/megapagos.client.js';

export interface DatosReintentoPago {
  metodoPago: 'pse' | 'breb';
  bancoCodigo?: string;
  tipoCliente?: '0' | '1';
  personType?: TipoPersonaPSE;
  tipoDocumento?: string;
  documentType?: TipoDocumentoPSE;
  numeroDocumento?: string;
  fullname?: string;
  nombres?: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  address?: string;
  urlRetorno?: string;
}

export interface ResultadoReintentoPago {
  servicioId: string;
  estadoPago: 'pendiente' | 'pagado';
  metodoPago: 'pse' | 'breb';
  monto: number;
  pseURL?: string;
  transactionId?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
}

function obtenerClienteUserId(clientes: unknown): string | null {
  if (!clientes) return null;
  if (Array.isArray(clientes)) {
    return (clientes[0] as { user_id?: string })?.user_id ?? null;
  }
  return (clientes as { user_id?: string })?.user_id ?? null;
}

@Injectable()
export class ReintentarPagoUseCase {
  private readonly logger = new Logger(ReintentarPagoUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly megapagosClient: MegapagosClient,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, key, { auth: { persistSession: false } });
  }

  async execute(
    userId: string,
    servicioId: string,
    solicitud: DatosReintentoPago,
    userRole?: string,
  ): Promise<ResultadoReintentoPago> {
    const metodo = solicitud.metodoPago;
    if (metodo !== 'pse' && metodo !== 'breb') {
      throw new BadRequestException('Método de pago no admitido. Debe ser "pse" o "breb"');
    }

    if (metodo === 'pse' && !solicitud.bancoCodigo) {
      throw new BadRequestException('Debes seleccionar un banco para pagar con PSE');
    }

    // 1. Validar existencia y pertenencia del servicio (Fail-Closed)
    const { data: servicio, error } = await this.admin
      .from('servicios')
      .select('id, cliente_id, precio, estado, estado_pago, direccion_recogida, tipos_lavado(nombre), clientes(user_id)')
      .eq('id', servicioId)
      .maybeSingle();

    if (error || !servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    const clienteUserId = obtenerClienteUserId(servicio.clientes);
    if (userRole !== 'admin' && (!clienteUserId || clienteUserId !== userId)) {
      throw new ForbiddenException('No tienes permiso para pagar este servicio');
    }

    // Validar máquina de estados: no permitir pagar servicios ya pagados o cancelados/finalizados
    if (servicio.estado_pago === 'pagado') {
      throw new ConflictException('Este servicio ya se encuentra pagado');
    }

    if (servicio.estado !== 'solicitado') {
      throw new ConflictException(
        `No se puede procesar el pago porque el servicio se encuentra en estado "${servicio.estado}"`,
      );
    }

    // 2. Obtener datos del cliente si faltan en la solicitud
    const { data: clienteFila } = await this.admin
      .from('clientes')
      .select('nombre, apellido, cedula, telefono')
      .eq('user_id', userId)
      .maybeSingle();

    const nombres = solicitud.nombres || clienteFila?.nombre || 'Cliente';
    const apellidos = solicitud.apellidos || clienteFila?.apellido || 'Lavacarti';
    const numeroDocumento = solicitud.numeroDocumento || clienteFila?.cedula || '1020304050';
    const telefono = solicitud.telefono || clienteFila?.telefono || '3001234567';

    let email = solicitud.email;
    if (!email) {
      const { data: userData } = await this.admin.auth.admin.getUserById(userId);
      email = userData.user?.email || 'cliente@lavacarti.com';
    }

    const referencia = `LAVA-${servicio.id.replace(/-/g, '').substring(0, 10).toUpperCase()}`;
    const tipoLavadoObj = Array.isArray(servicio.tipos_lavado)
      ? servicio.tipos_lavado[0]
      : (servicio.tipos_lavado as { nombre?: string } | null);
    const nombreTipoLavado = tipoLavadoObj?.nombre || 'Lavado';
    const descripcion = `Pago lavado: ${nombreTipoLavado} - ${referencia}`;

    const precio = Number(servicio.precio);

    try {
      let resultadoPago: ResultadoReintentoPago;

      if (metodo === 'pse') {
        const resPSE = await this.megapagosClient.crearTransaccionPSE({
          monto: precio,
          descripcion,
          referencia,
          bancoCodigo: solicitud.bancoCodigo!,
          tipoCliente: solicitud.tipoCliente ?? '0',
          personType: solicitud.personType,
          tipoDocumento: solicitud.tipoDocumento,
          documentType: solicitud.documentType,
          numeroDocumento,
          fullname: solicitud.fullname,
          nombres,
          apellidos,
          email,
          telefono,
          address: solicitud.address || servicio.direccion_recogida,
          urlRetorno: solicitud.urlRetorno,
        });

        resultadoPago = {
          servicioId,
          estadoPago: 'pendiente',
          metodoPago: 'pse',
          monto: precio,
          pseURL: resPSE.pseURL,
          transactionId: resPSE.transactionId,
        };
      } else {
        const resBreb = await this.megapagosClient.crearTransaccionBreb({
          monto: precio,
          descripcion,
          referencia,
          idempotencyKey: `${servicio.id}-${Date.now()}`,
          numeroDocumento,
          nombres,
          apellidos,
          email,
          telefono,
        });

        resultadoPago = {
          servicioId,
          estadoPago: 'pendiente',
          metodoPago: 'breb',
          monto: precio,
          key: resBreb.key,
          base64Qr: resBreb.base64Qr,
          expirationDate: resBreb.expirationDate,
          transactionId: resBreb.transactionId,
        };
      }

      // 3. Actualizar o crear registro en public.pagos y asegurar servicio en 'pendiente'
      const pagoExistente = await this.pagosRepositorio.buscarPorServicioId(servicioId);
      if (pagoExistente) {
        await this.pagosRepositorio.actualizarEstadoServicioYPago(
          servicioId,
          'pendiente',
          resultadoPago.transactionId,
          resultadoPago,
        );
      } else {
        await this.pagosRepositorio.crear({
          servicioId,
          monto: precio,
          metodoPago: metodo,
          pasarela: 'megapagos',
          referenciaPasarela: referencia,
          transaccionId: resultadoPago.transactionId,
          payloadRespuesta: resultadoPago,
        });
      }

      this.logger.log(`Reintento de pago iniciado para servicio ${servicioId} con tx ${resultadoPago.transactionId}`);
      return resultadoPago;
    } catch (error) {
      this.logger.error(`Error al reintentar pago en Megapagos: ${(error as Error).message}`);
      throw new InternalServerErrorException(
        `No pudimos iniciar el reintento de pago: ${(error as Error).message}`,
      );
    }
  }
}
