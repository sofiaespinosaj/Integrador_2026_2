import type { TomaVista } from './tipos';

// HU13 · T43 — Máquina de estados de UNA toma en la pantalla de captura (RF-46): inactiva → preparando → subiendo → lista | error.
// Pura (reducer), sin React. Lo clave: ante un error de subida se CONSERVAN la foto ya preparada y su claveToma, así «Reintentar»
// no obliga a fotografiar de nuevo y el backend no duplica la toma.

export type FaseSubida = 'inactiva' | 'preparando' | 'subiendo' | 'lista' | 'error';

export interface FotoLocal {
  uri: string;
  ancho: number;
  alto: number;
}

export interface ErrorSubida {
  mensaje: string;
  codigo: string;
  // true si la foto preparada sirve para reintentar; false si hay que volver a fotografiar.
  reintentable: boolean;
}

export interface EstadoSubida {
  fase: FaseSubida;
  foto: FotoLocal | null;
  claveToma: string | null;
  // Número de intento de subida de ESTA toma (1 la primera vez, 2 al reintentar…).
  intento: number;
  error: ErrorSubida | null;
  toma: TomaVista | null;
}

export type AccionSubida =
  | { tipo: 'capturada'; claveToma: string }
  | { tipo: 'preparada'; foto: FotoLocal }
  | { tipo: 'subiendo' }
  | { tipo: 'subida_ok'; toma: TomaVista; claveToma?: string }
  | { tipo: 'error'; mensaje: string; codigo: string; reintentable: boolean; claveToma?: string }
  | { tipo: 'reiniciar' };

export const ESTADO_INICIAL: EstadoSubida = { fase: 'inactiva', foto: null, claveToma: null, intento: 0, error: null, toma: null };

export function reducirSubida(estado: EstadoSubida, accion: AccionSubida): EstadoSubida {
  switch (accion.tipo) {
    case 'capturada':
      // Una captura nueva es una toma nueva: clave nueva y nada del estado anterior.
      return { ...ESTADO_INICIAL, fase: 'preparando', claveToma: accion.claveToma };
    case 'preparada':
      return estado.fase === 'preparando' ? { ...estado, foto: accion.foto } : estado;
    case 'subiendo':
      if (estado.foto === null || (estado.fase !== 'preparando' && estado.fase !== 'error')) return estado;
      return { ...estado, fase: 'subiendo', error: null, intento: estado.intento + 1 };
    case 'subida_ok':
      if (estado.fase !== 'subiendo' || (accion.claveToma !== undefined && accion.claveToma !== estado.claveToma)) return estado;
      return { ...estado, fase: 'lista', error: null, toma: accion.toma };
    case 'error':
      if (estado.fase === 'inactiva' || estado.fase === 'lista') return estado;
      if (accion.claveToma !== undefined && accion.claveToma !== estado.claveToma) return estado;
      return { ...estado, fase: 'error', error: { mensaje: accion.mensaje, codigo: accion.codigo, reintentable: accion.reintentable } };
    case 'reiniciar':
      return ESTADO_INICIAL;
  }
}
