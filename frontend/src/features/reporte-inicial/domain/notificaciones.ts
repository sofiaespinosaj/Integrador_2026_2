// HU15 · D13 · RH15-81 — Notificaciones del reporte guardadas en la base (tabla «notificaciones», migración E). Llegan por la API (camelCase) y en tiempo real
// (la fila de la tabla, snake_case). PURO. Se leen con desconfianza: lo raro se descarta y la ruta solo puede ser una de las dos pantallas del reporte.
// HU19 agrega cuatro tipos del reporte comparativo (comparativo_*).
export type TipoNotificacionReporte =
  | 'reporte_enviado'
  | 'reporte_no_aceptado'
  | 'reporte_aceptado'
  | 'comparativo_confirmado'
  | 'comparativo_validado'
  | 'comparativo_desacuerdo'
  | 'comparativo_resuelto';

export interface NotificacionReporte {
  id: string;
  servicioId: string;
  tipo: TipoNotificacionReporte;
  titulo: string;
  texto: string;
  ruta: string;
  leida: boolean;
  creadaAt: string;
}

const TIPOS: readonly string[] = ['reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado', 'comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto'];
const SEGMENTO = '[A-Za-z0-9%_-]+';
// Las pantallas del reporte inicial (HU15) y las del reporte comparativo (HU19: la del cliente y la del conductor).
const RUTAS = [
  new RegExp(`^/servicios/${SEGMENTO}/reporte$`),
  new RegExp(`^/reporte-inicial/${SEGMENTO}$`),
  new RegExp(`^/servicios/${SEGMENTO}/reporte-final$`),
  new RegExp(`^/reporte-comparativo/${SEGMENTO}$`),
];

export const rutaPermitida = (ruta: unknown): boolean => typeof ruta === 'string' && RUTAS.some((r) => r.test(ruta));

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

export function leerNotificacion(dato: unknown): NotificacionReporte | null {
  if (typeof dato !== 'object' || dato === null || Array.isArray(dato)) return null;
  const d = dato as Record<string, unknown>;
  const id = texto(d.id);
  const servicioId = texto(d.servicioId ?? d.servicio_id);
  const titulo = texto(d.titulo);
  const cuerpo = texto(d.texto);
  const creadaAt = texto(d.creadaAt ?? d.created_at);
  const tipo = typeof d.tipo === 'string' && TIPOS.includes(d.tipo) ? (d.tipo as TipoNotificacionReporte) : null;
  if (!id || !servicioId || !titulo || !cuerpo || !creadaAt || !tipo || !rutaPermitida(d.ruta)) return null;
  const leida = typeof d.leida === 'boolean' ? d.leida : d.leida_at !== null && d.leida_at !== undefined;
  return { id, servicioId, tipo, titulo, texto: cuerpo, ruta: d.ruta as string, leida, creadaAt };
}

export function leerNotificaciones(datos: unknown): NotificacionReporte[] {
  if (!Array.isArray(datos)) return [];
  return datos.map(leerNotificacion).filter((n): n is NotificacionReporte => n !== null);
}

// Una nueva va primero; si ya estaba (llegó por la API y por tiempo real), no se repite.
export function agregarNueva(lista: readonly NotificacionReporte[], nueva: NotificacionReporte): NotificacionReporte[] {
  return lista.some((n) => n.id === nueva.id) ? [...lista] : [nueva, ...lista];
}

// Marcarla leída NO la quita: se queda en el apartado, solo se ve apagada.
export function marcarLeidaEnLista(lista: readonly NotificacionReporte[], id: string): NotificacionReporte[] {
  return lista.map((n) => (n.id === id ? { ...n, leida: true } : n));
}

export const contarNoLeidas = (lista: readonly NotificacionReporte[]): number => lista.filter((n) => !n.leida).length;
