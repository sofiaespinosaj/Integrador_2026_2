import type { AccionEntrega, ComprobacionFinal } from '@/features/inspeccion/domain/inspeccionFinal';

// HU19 · T58 · RH19-50, CA 36 — El botón «Confirmar Entrega del Vehículo» del conductor FALLA CERRADO también con el reporte comparativo: además de la inspección final cerrada (HU18),
// solo se habilita con el reporte VALIDADO por el cliente o RESUELTO por administración. PURO: parte de lo que ya decidió la regla de la inspección final y solo AGREGA la comprobación
// del reporte (la regla de HU18 no se toca). Es una ayuda de interfaz: el candado real es el del backend (capa 1) y ES426 en la base (capa 2). Si la final no está lista, se conserva su
// mensaje: es el primer paso.
export type AccionEntregaConReporte = AccionEntrega | 'abrir_reporte';

export interface EstadoEntrega {
  habilitado: boolean;
  motivo: string | null;
  accion: AccionEntregaConReporte;
}

export const MOTIVO_COMPROBANDO_REPORTE = 'Comprobando el reporte comparativo…';
export const MOTIVO_REPORTE_NO_COMPROBADO = 'No se pudo comprobar el reporte comparativo';
export const MOTIVO_PRIMERO_CONFIRMAR = 'Primero confirma el reporte comparativo';
export const MOTIVO_ESPERANDO_AL_CLIENTE = 'Falta que el cliente valide el reporte comparativo';
export const MOTIVO_CON_DESACUERDO = 'El cliente no está de acuerdo con el reporte. Administración lo revisará y la entrega queda en espera';

export function estadoEntregaConReporte(base: EstadoEntrega, comprobacion: ComprobacionFinal, estadoReporte: string | null | undefined): EstadoEntrega {
  // La inspección final es el primer paso: mientras no esté lista, manda su mensaje.
  if (!base.habilitado) return base;
  if (comprobacion === 'cargando') return { habilitado: false, motivo: MOTIVO_COMPROBANDO_REPORTE, accion: 'ninguna' };
  if (comprobacion === 'ok' && typeof estadoReporte === 'string') {
    switch (estadoReporte) {
      case 'validado_cliente':
      case 'resuelto_admin':
        return base;
      case 'confirmado_conductor':
        return { habilitado: false, motivo: MOTIVO_ESPERANDO_AL_CLIENTE, accion: 'abrir_reporte' };
      case 'con_desacuerdo':
        return { habilitado: false, motivo: MOTIVO_CON_DESACUERDO, accion: 'abrir_reporte' };
      case 'sin_reporte':
      case 'generando':
      case 'borrador_ia':
      case 'borrador_manual':
        return { habilitado: false, motivo: MOTIVO_PRIMERO_CONFIRMAR, accion: 'abrir_reporte' };
      default:
        break;
    }
  }
  // 'error', «ok» sin datos, un estado desconocido o un valor raro: no se asume nada.
  return { habilitado: false, motivo: MOTIVO_REPORTE_NO_COMPROBADO, accion: 'reintentar' };
}
