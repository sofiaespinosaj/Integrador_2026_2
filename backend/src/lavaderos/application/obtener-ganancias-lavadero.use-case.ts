import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularLiquidacion } from '../../servicios/domain/liquidacion.js';

export interface ItemLiquidacionLavadero {
  id: string;
  servicioId: string;
  montoTotal: number;
  porcentajeLavadero: number;
  montoNetoLavadero: number;
  estadoPagoLavadero: 'pendiente' | 'liquidado';
  createdAt: string;
  liquidadoAt?: string | null;
}

export interface ResumenGananciasLavadero {
  saldoPendiente: number;
  saldoLiquidado: number;
  totalGanado: number;
  serviciosCompletados: number;
  liquidaciones: ItemLiquidacionLavadero[];
}

@Injectable()
export class ObtenerGananciasLavaderoUseCase {
  private readonly logger = new Logger(ObtenerGananciasLavaderoUseCase.name);
  private readonly admin: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, key, { auth: { persistSession: false } });
  }

  async execute(usuarioId: string): Promise<ResumenGananciasLavadero> {
    // 1. Obtener lavadero asociado al usuario
    const { data: lavadero, error: errLav } = await this.admin
      .from('lavaderos')
      .select('id')
      .eq('usuario_id', usuarioId)
      .maybeSingle();

    if (errLav || !lavadero) {
      return {
        saldoPendiente: 0,
        saldoLiquidado: 0,
        totalGanado: 0,
        serviciosCompletados: 0,
        liquidaciones: [],
      };
    }

    // 2. Auto-sincronizar servicios finalizados que no tengan liquidación registrada aún
    const { data: svcsFinalizados } = await this.admin
      .from('servicios')
      .select('id, precio, lavadero_id, conductor_id')
      .eq('lavadero_id', lavadero.id)
      .eq('estado', 'servicio_finalizado');

    if (svcsFinalizados && svcsFinalizados.length > 0) {
      for (const s of svcsFinalizados) {
        if (!s.conductor_id || !s.lavadero_id) {
          this.logger.warn(`Servicio ${s.id} omitido en auto-sincronización de lavadero: conductor_id o lavadero_id ausente.`);
          continue;
        }
        const desglose = calcularLiquidacion(Number(s.precio) || 0);
        await this.admin.from('liquidaciones_servicio').upsert(
          {
            servicio_id: s.id,
            monto_total: desglose.montoTotal,
            porcentaje_comision_admin: desglose.porcentajeAdmin,
            monto_comision_admin: desglose.comisionAdmin,
            lavadero_id: s.lavadero_id,
            porcentaje_lavadero: desglose.porcentajeLavadero,
            monto_neto_lavadero: desglose.montoLavadero,
            estado_pago_lavadero: 'pendiente',
            conductor_id: s.conductor_id,
            porcentaje_conductor: desglose.porcentajeConductor,
            monto_neto_conductor: desglose.montoConductor,
            estado_pago_conductor: 'pendiente',
          },
          { onConflict: 'servicio_id', ignoreDuplicates: true },
        );
      }
    }

    // 3. Consultar liquidaciones asociadas al lavadero
    const { data: liquidaciones, error: errLiq } = await this.admin
      .from('liquidaciones_servicio')
      .select('id, servicio_id, monto_total, porcentaje_lavadero, monto_neto_lavadero, estado_pago_lavadero, created_at, liquidado_at')
      .eq('lavadero_id', lavadero.id)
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
      const monto = Number(l.monto_neto_lavadero) || 0;
      if (l.estado_pago_lavadero === 'pendiente') {
        saldoPendiente += monto;
      } else if (l.estado_pago_lavadero === 'liquidado') {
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
        porcentajeLavadero: Number(l.porcentaje_lavadero),
        montoNetoLavadero: Number(l.monto_neto_lavadero),
        estadoPagoLavadero: l.estado_pago_lavadero,
        createdAt: l.created_at,
        liquidadoAt: l.liquidado_at,
      })),
    };
  }
}

