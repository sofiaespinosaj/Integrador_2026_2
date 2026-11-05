import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import { calcularLiquidacion, type DesgloseLiquidacion } from '../domain/liquidacion.js';
import type { ConfirmarEntregaDto } from '../presentation/dto/confirmar-entrega.dto.js';

export interface SolicitudConfirmarEntrega {
  servicioId: string;
  conductorUserId: string;
  coordenadas: ConfirmarEntregaDto;
}

export interface ResultadoFinalizarServicio {
  finalizado: boolean;
  servicioId: string;
  estado: string;
  liquidacion: DesgloseLiquidacion;
  finalizadoAt: string;
}

@Injectable()
export class FinalizarServicioConformeUseCase {
  private readonly logger = new Logger(FinalizarServicioConformeUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly cambiarEstado: CambiarEstadoServicioUseCase,
  ) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, key, { auth: { persistSession: false } });
  }

  async execute(solicitud: SolicitudConfirmarEntrega): Promise<ResultadoFinalizarServicio> {
    const { servicioId, conductorUserId, coordenadas } = solicitud;

    // 1. Consultar el servicio y verificar estado y pago previo (HU21)
    const { data: servicio, error: errSvc } = await this.admin
      .from('servicios')
      .select('id, estado, estado_pago, precio, conductor_id, lavadero_id, conductores(user_id)')
      .eq('id', servicioId)
      .maybeSingle();

    if (errSvc || !servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    if (servicio.estado_pago !== 'pagado') {
      throw new ConflictException('No se puede finalizar un servicio sin pago confirmado');
    }

    const rawCond = Array.isArray(servicio.conductores) ? servicio.conductores[0] : servicio.conductores;
    const userIdConductorAsignado = (rawCond as { user_id?: string } | undefined)?.user_id;
    if (!userIdConductorAsignado || userIdConductorAsignado !== conductorUserId) {
      throw new ConflictException('No tienes asignado este servicio para confirmar su entrega');
    }

    if (!servicio.conductor_id || !servicio.lavadero_id) {
      throw new ConflictException('El servicio no tiene asignado conductor o lavadero para liquidar');
    }

    if (servicio.estado === 'servicio_finalizado') {
      // Idempotencia: si ya está finalizado, retornar liquidación existente o auto-reparar
      const { data: liqExistente } = await this.admin
        .from('liquidaciones_servicio')
        .select('*')
        .eq('servicio_id', servicioId)
        .maybeSingle();

      let desglose: DesgloseLiquidacion;
      if (liqExistente) {
        desglose = {
          montoTotal: Number(liqExistente.monto_total),
          comisionAdmin: Number(liqExistente.monto_comision_admin),
          montoLavadero: Number(liqExistente.monto_neto_lavadero),
          montoConductor: Number(liqExistente.monto_neto_conductor),
          porcentajeAdmin: Number(liqExistente.porcentaje_comision_admin),
          porcentajeLavadero: Number(liqExistente.porcentaje_lavadero),
          porcentajeConductor: Number(liqExistente.porcentaje_conductor),
        };
      } else {
        desglose = calcularLiquidacion(Number(servicio.precio));
        // Auto-reparar la liquidación omitida en el intento previo
        await this.admin.from('liquidaciones_servicio').upsert(
          {
            servicio_id: servicioId,
            monto_total: desglose.montoTotal,
            porcentaje_comision_admin: desglose.porcentajeAdmin,
            monto_comision_admin: desglose.comisionAdmin,
            lavadero_id: servicio.lavadero_id,
            porcentaje_lavadero: desglose.porcentajeLavadero,
            monto_neto_lavadero: desglose.montoLavadero,
            estado_pago_lavadero: 'pendiente',
            conductor_id: servicio.conductor_id,
            porcentaje_conductor: desglose.porcentajeConductor,
            monto_neto_conductor: desglose.montoConductor,
            estado_pago_conductor: 'pendiente',
          },
          { onConflict: 'servicio_id', ignoreDuplicates: true },
        );
      }

      return {
        finalizado: true,
        servicioId,
        estado: 'servicio_finalizado',
        liquidacion: desglose,
        finalizadoAt: new Date().toISOString(),
      };
    }

    if (
      servicio.estado !== 'en_camino_regreso' &&
      servicio.estado !== 'vehiculo_entregado' &&
      servicio.estado !== 'servicio_finalizado'
    ) {
      throw new ConflictException(
        `El servicio no está en estado apto para confirmar entrega (estado actual: ${servicio.estado})`,
      );
    }

    // 2. Transición hacia vehiculo_entregado (si está en camino de regreso)
    if (servicio.estado === 'en_camino_regreso') {
      await this.cambiarEstado.execute({
        servicioId,
        estadoEsperado: 'en_camino_regreso',
        estadoDestino: 'vehiculo_entregado',
        rol: 'conductor',
        actorId: conductorUserId,
      });
    }

    // 3. Transición de vehiculo_entregado a servicio_finalizado (rol sistema)
    await this.cambiarEstado.execute({
      servicioId,
      estadoEsperado: 'vehiculo_entregado',
      estadoDestino: 'servicio_finalizado',
      rol: 'sistema',
      actorId: null,
    });

    const timestamp = new Date().toISOString();

    // 4. Registro auditable de entrega en la tabla servicios
    const { error: errUpdateSvc } = await this.admin
      .from('servicios')
      .update({
        finalizado_at: timestamp,
        latitud_entrega_real: coordenadas.latitud,
        longitud_entrega_real: coordenadas.longitud,
      })
      .eq('id', servicioId);

    if (errUpdateSvc) {
      this.logger.error(`Error al registrar auditoría de entrega en servicio ${servicioId}: ${errUpdateSvc.message}`);
      throw new InternalServerErrorException('Error al registrar la auditoría de entrega');
    }

    // 5. Acreditación atómica de saldos (HU22 -> Insumo Nómina HU41)
    const desglose = calcularLiquidacion(Number(servicio.precio));

    const { error: errLiq } = await this.admin
      .from('liquidaciones_servicio')
      .upsert(
        {
          servicio_id: servicioId,
          monto_total: desglose.montoTotal,
          porcentaje_comision_admin: desglose.porcentajeAdmin,
          monto_comision_admin: desglose.comisionAdmin,
          lavadero_id: servicio.lavadero_id,
          porcentaje_lavadero: desglose.porcentajeLavadero,
          monto_neto_lavadero: desglose.montoLavadero,
          estado_pago_lavadero: 'pendiente',
          conductor_id: servicio.conductor_id,
          porcentaje_conductor: desglose.porcentajeConductor,
          monto_neto_conductor: desglose.montoConductor,
          estado_pago_conductor: 'pendiente',
        },
        { onConflict: 'servicio_id' },
      );

    if (errLiq) {
      this.logger.error(`Error al persistir liquidación para servicio ${servicioId}: ${errLiq.message}`);
      throw new InternalServerErrorException('Error al registrar la liquidación financiera del servicio');
    }

    this.logger.log(
      `Servicio ${servicioId} finalizado conforme por conductor ${conductorUserId}. ` +
        `Liquidación acreditada (Admin: $${desglose.comisionAdmin}, Lavadero: $${desglose.montoLavadero}, Conductor: $${desglose.montoConductor})`,
    );

    return {
      finalizado: true,
      servicioId,
      estado: 'servicio_finalizado',
      liquidacion: desglose,
      finalizadoAt: timestamp,
    };
  }

  async obtenerGananciasConductor(conductorUserId: string) {
    const { data: cond, error: errCond } = await this.admin
      .from('conductores')
      .select('id')
      .eq('user_id', conductorUserId)
      .maybeSingle();

    if (errCond || !cond) {
      return {
        saldoPendiente: 0,
        saldoLiquidado: 0,
        totalGanado: 0,
        serviciosCompletados: 0,
        liquidaciones: [],
      };
    }

    const { data: liquidaciones, error: errLiq } = await this.admin
      .from('liquidaciones_servicio')
      .select('id, servicio_id, monto_total, porcentaje_conductor, monto_neto_conductor, estado_pago_conductor, created_at, liquidado_at')
      .eq('conductor_id', cond.id)
      .order('created_at', { ascending: false });

    if (errLiq || !liquidaciones) {
      return {
        saldoPendiente: 0,
        saldoLiquidado: 0,
        totalGanado: 0,
        serviciosCompletados: 0,
        liquidaciones: [],
      };
    }

    let saldoPendiente = 0;
    let saldoLiquidado = 0;

    for (const l of liquidaciones) {
      const monto = Number(l.monto_neto_conductor) || 0;
      if (l.estado_pago_conductor === 'pendiente') {
        saldoPendiente += monto;
      } else if (l.estado_pago_conductor === 'liquidado') {
        saldoLiquidado += monto;
      }
    }

    return {
      saldoPendiente,
      saldoLiquidado,
      totalGanado: saldoPendiente + saldoLiquidado,
      serviciosCompletados: liquidaciones.length,
      liquidaciones: liquidaciones.map((l) => ({
        id: l.id,
        servicioId: l.servicio_id,
        montoTotal: Number(l.monto_total),
        porcentajeConductor: Number(l.porcentaje_conductor),
        montoNetoConductor: Number(l.monto_neto_conductor),
        estadoPagoConductor: l.estado_pago_conductor,
        createdAt: l.created_at,
        liquidadoAt: l.liquidado_at,
      })),
    };
  }
}
