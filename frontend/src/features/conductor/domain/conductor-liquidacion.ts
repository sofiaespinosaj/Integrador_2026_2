import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';

// Comisión del conductor configurada en la base de datos (default 25.00% según HU22)
export const PORCENTAJE_CONDUCTOR_DEFAULT = 25;

export interface InfoLiquidacionConductor {
  precioTotal: number;
  porcentaje: number;
  gananciaMonto: number;
  estadoPago: 'pendiente' | 'liquidado';
  esRealDb: boolean;
}

/**
 * Obtiene la ganancia y porcentaje del conductor.
 * Si el servicio ya cuenta con registro en `liquidaciones_servicio`, toma los valores exactos persistidos en BD.
 * Si el servicio aún está en curso, proyecta la ganancia real en base a la tarifa total y el 25% oficial.
 */
export function obtenerLiquidacionServicio(servicio: ServicioActivoConductorDetalle): InfoLiquidacionConductor {
  const raw = servicio.liquidaciones_servicio;
  const liq = Array.isArray(raw) ? raw[0] : raw;
  const precioTotal = servicio.precio ? Number(servicio.precio) : 0;

  if (liq && liq.monto_neto_conductor != null) {
    return {
      precioTotal: Number(liq.monto_total) || precioTotal,
      porcentaje: Number(liq.porcentaje_conductor) || PORCENTAJE_CONDUCTOR_DEFAULT,
      gananciaMonto: Number(liq.monto_neto_conductor),
      estadoPago: liq.estado_pago_conductor,
      esRealDb: true,
    };
  }

  const porcentaje = PORCENTAJE_CONDUCTOR_DEFAULT;
  const gananciaMonto = Math.round((precioTotal * porcentaje) / 100);
  return {
    precioTotal,
    porcentaje,
    gananciaMonto,
    estadoPago: 'pendiente',
    esRealDb: false,
  };
}

