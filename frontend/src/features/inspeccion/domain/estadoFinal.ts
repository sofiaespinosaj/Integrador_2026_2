import type { VistaInspeccionFinal } from './tiposFinal';

// HU18 · T29 — Estado de la pantalla de la inspección FINAL (D18). Conserva la última vista cargada aunque falle una recarga y NO guarda
// nada para después: sin conexión se avisa y se deshabilitan cierre y excepciones, no hay cola local.

export interface EstadoInspeccionFinal {
  estado: 'cargando' | 'lista' | 'error';
  vista: VistaInspeccionFinal | null;
  error: string | null;
  sinConexion: boolean;
  soloLectura: boolean;
}

export const ESTADO_INICIAL_FINAL: EstadoInspeccionFinal = { estado: 'cargando', vista: null, error: null, sinConexion: false, soloLectura: false };

export type EventoInspeccionFinal =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; vista: VistaInspeccionFinal; lectura: boolean }
  | { tipo: 'fallo'; mensaje: string; codigo: unknown }
  | { tipo: 'vista'; vista: VistaInspeccionFinal }
  | { tipo: 'operacion_ok' }
  | { tipo: 'operacion_fallo'; codigo: unknown };

export function esFalloDeRed(codigo: unknown): boolean {
  return codigo === 'SIN_CONEXION' || codigo === 'TIEMPO_AGOTADO';
}

export function reducirInspeccionFinal(s: EstadoInspeccionFinal, e: EventoInspeccionFinal): EstadoInspeccionFinal {
  switch (e.tipo) {
    case 'cargando':
      return { ...s, estado: 'cargando', error: null };
    case 'ok':
      return { estado: 'lista', vista: e.vista, error: null, sinConexion: false, soloLectura: e.lectura || e.vista.cerrada === true };
    case 'fallo':
      return { ...s, estado: 'error', error: e.mensaje, sinConexion: esFalloDeRed(e.codigo) };
    case 'vista':
      return { ...s, vista: e.vista, soloLectura: s.soloLectura || e.vista.cerrada === true };
    case 'operacion_ok':
      return { ...s, sinConexion: false };
    case 'operacion_fallo':
      return { ...s, sinConexion: esFalloDeRed(e.codigo) };
  }
}
