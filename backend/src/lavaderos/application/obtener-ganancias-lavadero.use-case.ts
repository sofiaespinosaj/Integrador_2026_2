import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

    // 2. Consultar liquidaciones asociadas al lavadero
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

