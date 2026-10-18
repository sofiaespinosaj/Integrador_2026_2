import type { RespuestaDelCliente, ResumenReporte } from './tipos';

// HU15 · T32 · RH15-63, RH15-65, RH15-68 — Los textos que ve la persona, en español y PUROS. Nunca muestran «NaN», «undefined» ni «null»: un dato
// raro del servidor cae a un texto neutro. La banda de confianza solo se muestra como texto (nunca el número).

const propio = <T>(tabla: Readonly<Record<string, T>>, clave: unknown): T | null =>
  typeof clave === 'string' && Object.hasOwn(tabla, clave) ? (tabla[clave] as T) : null;

const TEXTO_BANDA: Readonly<Record<string, string>> = Object.freeze({
  baja: 'Confianza baja',
  media: 'Confianza media',
  alta: 'Confianza alta',
});

export const textoBanda = (banda: unknown): string | null => propio(TEXTO_BANDA, banda);

const ETIQUETA_ESTADO: Readonly<Record<string, string>> = Object.freeze({
  generando: 'Generando reporte…',
  borrador_ia: 'Borrador por revisar',
  borrador_manual: 'Borrador por elaborar',
  enviado_cliente: 'Enviado al cliente',
  aceptado: 'Aceptado por el cliente',
  con_discrepancia: 'El cliente no estuvo de acuerdo',
  reemplazado: 'Versión anterior',
});

export const TEXTO_ESTADO_DESCONOCIDO = 'Estado desconocido';
export const TEXTO_SIN_RESPUESTA = 'El cliente no ha respondido';

// `sinRespuesta` (24 h sin que el cliente conteste, lo calcula el servidor) solo cambia el texto de «enviado al cliente».
export function etiquetaEstado(estado: unknown, opciones: { sinRespuesta?: boolean } = {}): string {
  if (estado === 'enviado_cliente' && opciones.sinRespuesta === true) return TEXTO_SIN_RESPUESTA;
  return propio(ETIQUETA_ESTADO, estado) ?? TEXTO_ESTADO_DESCONOCIDO;
}

const NO_SE_PUDO_AUTOMATICO = 'No pudimos generar el reporte automático. Elabóralo a mano.';
const TEXTO_MODO_MANUAL: Readonly<Record<string, string>> = Object.freeze({
  ia_apagada: 'Este reporte se elabora a mano.',
  fallo_proveedor: NO_SE_PUDO_AUTOMATICO,
  tiempo_agotado: NO_SE_PUDO_AUTOMATICO,
  salida_invalida: NO_SE_PUDO_AUTOMATICO,
  tope_excedido: NO_SE_PUDO_AUTOMATICO,
  ajuste_discrepancia: 'Versión nueva: revisa lo que el cliente marcó y ajusta el reporte.',
});

export const textoModoManual = (motivo: unknown): string | null => propio(TEXTO_MODO_MANUAL, motivo);

export const TIPO_DANO_DESCONOCIDO = 'Otro daño';

// La etiqueta del tipo la manda el servidor (en español); si falta o es basura, «Otro daño».
export function etiquetaTipoDano(etiqueta: unknown): string {
  if (typeof etiqueta !== 'string') return TIPO_DANO_DESCONOCIDO;
  const limpia = etiqueta.trim();
  if (limpia === '' || limpia.length > 60 || /^(null|undefined|nan)$/i.test(limpia)) return TIPO_DANO_DESCONOCIDO;
  return limpia;
}

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const EPSILON = 1e-9;

// Alternativa en texto de la zona dibujada (RH15-68): dónde cae el CENTRO de la zona, en una cuadrícula de 3 × 3. Una zona inválida no tiene ubicación.
export function ubicacionAproximada(zona: unknown): string | null {
  if (typeof zona !== 'object' || zona === null) return null;
  const { x, y, ancho, alto } = zona as Record<string, unknown>;
  if (!esNumero(x) || !esNumero(y) || !esNumero(ancho) || !esNumero(alto)) return null;
  if (x < 0 || y < 0 || ancho <= 0 || alto <= 0 || x + ancho > 1 + EPSILON || y + alto > 1 + EPSILON) return null;
  const columna = x + ancho / 2 < 1 / 3 ? 0 : x + ancho / 2 < 2 / 3 ? 1 : 2;
  const fila = y + alto / 2 < 1 / 3 ? 0 : y + alto / 2 < 2 / 3 ? 1 : 2;
  const NOMBRES = [
    ['arriba a la izquierda', 'arriba al centro', 'arriba a la derecha'],
    ['a la izquierda', 'al centro', 'a la derecha'],
    ['abajo a la izquierda', 'abajo al centro', 'abajo a la derecha'],
  ] as const;
  return NOMBRES[fila]![columna]!;
}

// Un conteo del servidor solo se acepta si es un entero no negativo; si no, cuenta como cero.
const conteo = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);
const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

export const TEXTO_SIN_DANOS = 'Sin daños registrados';

export function resumenTexto(resumen: Partial<ResumenReporte> | null | undefined): string {
  const r = (typeof resumen === 'object' && resumen !== null ? resumen : {}) as Record<string, unknown>;
  const partes: string[] = [];
  const confirmados = conteo(r.confirmados);
  const descartados = conteo(r.descartados);
  const agregados = conteo(r.agregados);
  const propuestos = conteo(r.propuestos);
  if (confirmados > 0) partes.push(plural(confirmados, 'confirmado', 'confirmados'));
  if (descartados > 0) partes.push(plural(descartados, 'descartado', 'descartados'));
  if (agregados > 0) partes.push(plural(agregados, 'agregado a mano', 'agregados a mano'));
  if (propuestos > 0) partes.push(`${propuestos} por revisar`);
  if (partes.length === 0) return TEXTO_SIN_DANOS;
  const baja = conteo(r.bajaConfianza);
  if (baja > 0) partes.push(`${baja} de confianza baja`);
  return partes.join(' · ');
}

// Lo que el conductor lee de la respuesta del cliente (RH15-78).
export function textoRespuestaDelCliente(respuesta: Pick<RespuestaDelCliente, 'aceptado' | 'conCorrecciones'> | null | undefined): string | null {
  if (typeof respuesta !== 'object' || respuesta === null || typeof respuesta.aceptado !== 'boolean') return null;
  if (!respuesta.aceptado) return 'El cliente no estuvo de acuerdo con el reporte.';
  return respuesta.conCorrecciones === true ? 'El cliente aceptó el reporte con correcciones.' : 'El cliente aceptó el reporte.';
}

// El aviso del banner del panel del conductor: lo que el cliente respondió (RH15-78). Un aviso raro no tiene texto.
export function textoAviso(aviso: { estado?: unknown; conCorrecciones?: unknown; escalado?: unknown } | null | undefined): string | null {
  if (typeof aviso !== 'object' || aviso === null) return null;
  if (aviso.estado === 'aceptado') return textoRespuestaDelCliente({ aceptado: true, conCorrecciones: aviso.conCorrecciones === true });
  if (aviso.estado === 'con_discrepancia') {
    const base = textoRespuestaDelCliente({ aceptado: false, conCorrecciones: false }) as string;
    return aviso.escalado === true ? `${base} Administración ya está al tanto de este reporte.` : base;
  }
  return null;
}

// Cuántos avisos se muestran de una vez en el banner (el resto solo se cuenta).
export const MAXIMO_AVISOS_VISIBLES = 3;

export function avisosVisibles<T>(avisos: readonly T[] | null | undefined): { visibles: T[]; restantes: number } {
  if (!Array.isArray(avisos)) return { visibles: [], restantes: 0 };
  return { visibles: avisos.slice(0, MAXIMO_AVISOS_VISIBLES), restantes: Math.max(0, avisos.length - MAXIMO_AVISOS_VISIBLES) };
}
