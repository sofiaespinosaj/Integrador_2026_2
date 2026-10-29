import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { EstadoPago, PagosRepositorio } from '../domain/pago.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';

export interface ResultadoVerificacionPago {
  servicioId: string;
  estadoPago: EstadoPago;
  metodoPago: string;
  monto: number;
  transaccionId?: string;
  mensaje?: string;
}

function obtenerClienteUserId(clientes: unknown): string | null {
  if (!clientes) return null;
  if (Array.isArray(clientes)) {
    return (clientes[0] as { user_id?: string })?.user_id ?? null;
  }
  return (clientes as { user_id?: string })?.user_id ?? null;
}

@Injectable()
export class VerificarPagoUseCase {
  private readonly logger = new Logger(VerificarPagoUseCase.name);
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

  async execute(userId: string, servicioId: string, userRole?: string): Promise<ResultadoVerificacionPago> {
    // 1. Validar pertenencia del servicio al cliente (Fail-Closed)
    const { data: servicio, error } = await this.admin
      .from('servicios')
      .select('id, cliente_id, precio, estado_pago, clientes(user_id)')
      .eq('id', servicioId)
      .maybeSingle();

    if (error || !servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    const clienteUserId = obtenerClienteUserId(servicio.clientes);
    if (userRole !== 'admin' && (!clienteUserId || clienteUserId !== userId)) {
      throw new ForbiddenException('No tienes permiso para consultar este servicio');
    }

    // 2. Buscar registro del pago asociado
    const pago = await this.pagosRepositorio.buscarPorServicioId(servicioId);
    if (!pago) {
      return {
        servicioId,
        estadoPago: (servicio.estado_pago as EstadoPago) || 'pendiente',
        metodoPago: 'pse',
        monto: Number(servicio.precio),
      };
    }

    // 3. Si ya estaba en 'pagado', devolver sin necesidad de consultar pasarela
    if (pago.estado === 'pagado') {
      return {
        servicioId,
        estadoPago: 'pagado',
        metodoPago: pago.metodoPago,
        monto: pago.monto,
        transaccionId: pago.transaccionId || undefined,
      };
    }

    // 4. Si tiene transacción en Megapagos, consultar estado en tiempo real
    if (pago.transaccionId) {
      try {
        const consulta = await this.megapagosClient.consultarEstadoTransaccion(pago.transaccionId);
        if (consulta.estado !== pago.estado && consulta.estado !== 'pendiente') {
          // Si cambió a 'pagado' o 'fallido', actualizar atómicamente servicio y pago
          await this.pagosRepositorio.actualizarEstadoServicioYPago(
            servicioId,
            consulta.estado,
            pago.transaccionId,
            { verificadoEn: new Date().toISOString(), ...consulta },
          );
          pago.estado = consulta.estado;
          this.logger.log(`Estado de pago sincronizado a ${consulta.estado} para servicio ${servicioId}`);
        }
      } catch (err) {
        this.logger.warn(
          `No se pudo consultar estado en Megapagos para ${pago.transaccionId}: ${(err as Error).message}`,
        );
      }
    }

    return {
      servicioId,
      estadoPago: pago.estado,
      metodoPago: pago.metodoPago,
      monto: pago.monto,
      transaccionId: pago.transaccionId || undefined,
    };
  }
}
