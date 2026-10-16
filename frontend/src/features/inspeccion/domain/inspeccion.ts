import type { Advertencia, AnguloVista, EstadoAvance, Orientacion, VistaInspeccion } from './tipos';

// HU13 · T40 — Dominio puro de la inspección en la app: textos y cuentas que muestran la lista de ángulos y el resumen. Todo en
// español y sin «NaN», «undefined» ni «null» en pantalla aunque falten datos (RF-47).

const ETIQUETAS_AVANCE: Record<EstadoAvance, string> = {
  pendiente: 'Pendiente',
  tomada: 'Por confirmar',
  confirmada: 'Confirmada',
  con_advertencia: 'Confirmada con avisos',
};

export function etiquetaAvance(estado: EstadoAvance): string {
  return Object.hasOwn(ETIQUETAS_AVANCE, estado) ? ETIQUETAS_AVANCE[estado] : ETIQUETAS_AVANCE.pendiente;
}

const estaConfirmado = (a: AnguloVista) => a.estado === 'confirmada' || a.estado === 'con_advertencia';
const angulosDe = (v: VistaInspeccion | null | undefined): AnguloVista[] => (Array.isArray(v?.angulos) ? (v as VistaInspeccion).angulos : []);

// Cuántos ángulos OBLIGATORIOS hay y cuántos están confirmados (con o sin avisos). Los opcionales no cuentan.
export function conteoObligatorios(v: VistaInspeccion | null | undefined): { confirmados: number; total: number } {
  const obligatorios = angulosDe(v).filter((a) => a.obligatorio);
  return { confirmados: obligatorios.filter(estaConfirmado).length, total: obligatorios.length };
}

export function resumenDeAvance(v: VistaInspeccion | null | undefined): string {
  if (!v || !Array.isArray(v.angulos)) return 'Aún no hay fotos';
  if (v.cerrada) return 'Inspección cerrada';
  const { confirmados, total } = conteoObligatorios(v);
  if (total > 0 && confirmados === total) return 'Todas las fotos obligatorias están confirmadas';
  return `${confirmados} de ${total} fotos obligatorias confirmadas`;
}

// El siguiente ángulo a atender: primero los obligatorios sin confirmar (en el orden de la plantilla), después los opcionales
// pendientes. null si no queda ninguno.
export function primerAnguloPendiente(v: VistaInspeccion | null | undefined): AnguloVista | null {
  const porOrden = [...angulosDe(v)].sort((a, b) => a.orden - b.orden);
  return (
    porOrden.find((a) => a.obligatorio && !estaConfirmado(a)) ?? porOrden.find((a) => !a.obligatorio && a.estado === 'pendiente') ?? null
  );
}

export function tituloAngulo(a: Pick<AnguloVista, 'etiqueta' | 'obligatorio'>): string {
  const etiqueta = typeof a.etiqueta === 'string' && a.etiqueta.trim().length > 0 ? a.etiqueta.trim() : 'Foto';
  return a.obligatorio === false ? `${etiqueta} (opcional)` : etiqueta;
}

// Aviso para girar el celular. Los ángulos apaisados (frente, trasera, laterales, capó, tablero y habitáculo) salen completos con el
// celular en horizontal, y la pantalla de captura gira SOLA con él. La app no puede leer el bloqueo de rotación del sistema: por eso,
// en vertical y solo en esos ángulos, explica cómo activar el giro según la plataforma. Los demás ángulos no muestran nada.
const GIRA = 'Gira el celular a horizontal.';

export function textoRotacion(orientacion: Orientacion | string | null | undefined, plataforma: string | null | undefined): string | null {
  if (orientacion !== 'apaisada') return null;
  if (plataforma === 'ios') return `${GIRA} Si la pantalla no gira, desactiva el bloqueo de orientación en el Centro de control.`;
  if (plataforma === 'android') return `${GIRA} Si la pantalla no gira, activa «Rotación automática» en el panel rápido.`;
  return `${GIRA} Si la pantalla no gira, activa la rotación automática de tu celular.`;
}

// «Intento 3»: solo desde el segundo.
export function textoIntento(intento: number | null | undefined): string {
  return typeof intento === 'number' && Number.isInteger(intento) && intento >= 2 ? `Intento ${intento}` : '';
}

// Los textos de los avisos de calidad, en el orden en que llegan, sin vacíos.
export function textoAdvertencias(problemas: readonly Advertencia[] | null | undefined): string[] {
  if (!Array.isArray(problemas)) return [];
  return problemas.map((p) => (typeof p?.texto === 'string' ? p.texto.trim() : '')).filter((t) => t.length > 0);
}

// 429: cuánto esperar. Cualquier valor que no sea un número positivo cae en un texto genérico.
export function esperaEnTexto(segundos: unknown): string {
  if (typeof segundos !== 'number' || !Number.isFinite(segundos) || segundos <= 0) return 'Espera unos segundos';
  if (segundos < 60) {
    const s = Math.ceil(segundos);
    return `Espera ${s} ${s === 1 ? 'segundo' : 'segundos'}`;
  }
  const minutos = Math.ceil(segundos / 60);
  return `Espera ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
}

// ¿Se puede reintentar la subida con la MISMA claveToma? Solo ante una red caída o tiempo agotado (sin respuesta) y errores del
// servidor (5xx). Los 4xx ya dicen qué pasó (incluido el 429, que pide esperar): no se reintentan a ciegas.
export function puedeReintentarSubida(error: { status?: number; hayRespuesta: boolean }): boolean {
  if (!error.hayRespuesta) return true;
  return typeof error.status === 'number' && error.status >= 500 && error.status <= 599;
}
