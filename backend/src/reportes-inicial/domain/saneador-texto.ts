// HU15 — Saneador de texto (RH15-16, RH15-62). Todo texto que llega del modelo (descripción de un hallazgo) o de una persona (comentarios)
// pasa por aquí ANTES de guardarse y de mostrarse. PURO: sin base ni red.
//
// Qué hace: normaliza (NFC), quita caracteres de control e invisibles (los que sirven para esconder texto), quita marcado (< > y
// comillas invertidas) y enlaces (conserva el texto de un enlace de markdown y quita su dirección), junta los espacios y recorta al
// máximo contando PUNTOS DE CÓDIGO (un emoji no se parte por la mitad).
// Qué NO hace: no «entiende» el texto. Una instrucción escrita en una foto («ignora lo anterior…») sale como un texto cualquiera, de
// largo limitado, que nunca se concatena a un prompt ni se ejecuta (el prompt es fijo y la salida del modelo solo se acepta con el
// esquema estricto del validador). Es la defensa en capas: aquí solo se acota y se limpia.

// Iguales a los CHECK de reporte_hallazgos (migración A).
export const LIMITE_DESCRIPCION = 140;
export const LIMITE_COMENTARIO = 280;

// Rangos de caracteres como NÚMEROS (código Unicode): así el archivo no contiene caracteres invisibles ni secuencias de escape
// difíciles de leer, y cada rango se puede revisar uno a uno.
type Rango = readonly [desde: number, hasta: number];
const clase = (rangos: readonly Rango[]) =>
  new RegExp(`[${rangos.map(([a, b]) => `${String.fromCodePoint(a)}-${String.fromCodePoint(b)}`).join('')}]`, 'g');

// Saltos, tabulaciones y separadores de línea o párrafo (U+2028, U+2029) se vuelven un espacio.
const ESPACIOS_DE_CONTROL = clase([[0x09, 0x0d], [0x2028, 0x2029]]);
// El resto de controles (C0, DEL y C1) se quita sin dejar nada.
const CONTROLES = clase([[0x00, 0x08], [0x0e, 0x1f], [0x7f, 0x9f]]);
// Invisibles que sirven para esconder texto: guion blando, ancho cero, marcas direccionales y de aislamiento, operadores invisibles,
// BOM y rellenos de Hangul. NO se quitan los selectores de variación (U+FE00 a U+FE0F): sin ellos un emoji cambia de aspecto.
const INVISIBLES = clase([
  [0x00ad, 0x00ad], [0x034f, 0x034f], [0x061c, 0x061c], [0x115f, 0x1160], [0x17b4, 0x17b5], [0x180b, 0x180e],
  [0x200b, 0x200f], [0x202a, 0x202e], [0x2060, 0x206f], [0x3164, 0x3164], [0xfeff, 0xfeff], [0xffa0, 0xffa0],
]);
const ENLACE_MARKDOWN = /\[([^\]]*)\]\([^)]*\)/g;
const DIRECCIONES = /(?:https?:\/\/|www\.)\S+/gi;
const MARCADO = /[<>`[\]]/g;

export function sanearTexto(valor: unknown, max: number): string {
  if (!Number.isInteger(max) || max < 1) throw new Error('El máximo de caracteres no es válido');
  if (typeof valor !== 'string') return '';

  const limpio = valor
    .normalize('NFC')
    .replace(ESPACIOS_DE_CONTROL, ' ')
    .replace(CONTROLES, '')
    .replace(INVISIBLES, '')
    .replace(ENLACE_MARKDOWN, '$1')
    .replace(DIRECCIONES, ' ')
    .replace(MARCADO, '')
    .replace(/\s+/g, ' ')
    .trim();

  const puntos = Array.from(limpio);
  if (puntos.length <= max) return limpio;
  return puntos.slice(0, max).join('').trimEnd();
}
