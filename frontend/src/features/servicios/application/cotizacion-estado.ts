import type { CotizacionCancelacion } from '../domain/cancelacion';

// Estado de la cotización de la hoja de cancelación (HU29). Reductor puro: sin red, sin reloj, sin React.
export type EstadoCotizacion =
  | { fase: 'cargando' }
  | { fase: 'listo'; cotizacion: CotizacionCancelacion; avisoCambio: boolean }
  | { fase: 'error'; sinConexion: boolean }
  // Final: el servicio ya no se puede cancelar o ya no existe para esta persona.
  | { fase: 'cerrado'; motivo: 'avanzo' | 'noEncontrado' };

export type AccionCotizacion =
  | { tipo: 'recotizar' }
  | { tipo: 'recibida'; cotizacion: CotizacionCancelacion }
  | { tipo: 'fallo'; estadoHttp: number | null }
  // 409 CANCELACION_CAMBIO: la cotización nueva sustituye a la anterior y se avisa.
  | { tipo: 'cambio'; cotizacion: CotizacionCancelacion }
  // 409 SERVICIO_YA_AVANZO.
  | { tipo: 'yaAvanzo' };

export const ESTADO_INICIAL_COTIZACION: EstadoCotizacion = { fase: 'cargando' };

const AVANZO: EstadoCotizacion = { fase: 'cerrado', motivo: 'avanzo' };

export function reducirCotizacion(estado: EstadoCotizacion, accion: AccionCotizacion): EstadoCotizacion {
  if (estado.fase === 'cerrado') return estado;
  switch (accion.tipo) {
    case 'recotizar':
      return { fase: 'cargando' };
    case 'recibida':
      return accion.cotizacion.estadoPermiteCancelar ? { fase: 'listo', cotizacion: accion.cotizacion, avisoCambio: false } : AVANZO;
    case 'cambio':
      return accion.cotizacion.estadoPermiteCancelar ? { fase: 'listo', cotizacion: accion.cotizacion, avisoCambio: true } : AVANZO;
    case 'fallo':
      return accion.estadoHttp === 404 ? { fase: 'cerrado', motivo: 'noEncontrado' } : { fase: 'error', sinConexion: accion.estadoHttp === null };
    case 'yaAvanzo':
      return AVANZO;
  }
}
