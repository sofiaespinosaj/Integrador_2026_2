/**
 * HU22: Modelo y cálculo de liquidación financiera por servicio finalizado.
 *
 * Los porcentajes son TENTATIVOS a la espera de confirmación definitiva por la administración:
 * - Plataforma / Administración: 35.00%
 * - Lavadero Aliado: 40.00%
 * - Conductor: 25.00%
 * Total: 100.00%
 */

export const PORCENTAJE_ADMIN_TENTATIVO = 35.0;
export const PORCENTAJE_LAVADERO_TENTATIVO = 40.0;
export const PORCENTAJE_CONDUCTOR_TENTATIVO = 25.0;

export interface DesgloseLiquidacion {
  montoTotal: number;
  comisionAdmin: number;
  montoLavadero: number;
  montoConductor: number;
  porcentajeAdmin: number;
  porcentajeLavadero: number;
  porcentajeConductor: number;
}

export function calcularLiquidacion(montoTotal: number): DesgloseLiquidacion {
  const total = Math.max(0, Number(montoTotal) || 0);

  // Redondeo exacto a 2 decimales para evitar descuadres contables
  const comisionAdmin = Math.round(total * (PORCENTAJE_ADMIN_TENTATIVO / 100) * 100) / 100;
  const montoLavadero = Math.round(total * (PORCENTAJE_LAVADERO_TENTATIVO / 100) * 100) / 100;
  
  // El remanente exacto se asigna al conductor para que la suma cuadre al centavo con total
  const montoConductor = Math.round((total - comisionAdmin - montoLavadero) * 100) / 100;

  return {
    montoTotal: total,
    comisionAdmin,
    montoLavadero,
    montoConductor,
    porcentajeAdmin: PORCENTAJE_ADMIN_TENTATIVO,
    porcentajeLavadero: PORCENTAJE_LAVADERO_TENTATIVO,
    porcentajeConductor: PORCENTAJE_CONDUCTOR_TENTATIVO,
  };
}

