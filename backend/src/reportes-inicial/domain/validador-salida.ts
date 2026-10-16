import { LIMITE_DESCRIPCION, sanearTexto } from './saneador-texto.js';
import { esTipoDano, type TipoDano } from './tipos-dano.js';

// HU15 — Validador de la salida del modelo de visión (RH15-14, RH15-14b, RH15-15, RH15-16). PURO: sin base ni red.
//
// La salida de un modelo de lenguaje es DATO NO CONFIABLE. Aquí se exige un esquema estricto y se DESCARTA lo que no encaje, sin tumbar
// el resto (tabla de casos V1–V17 de requirements.md):
//   { "hallazgos": [ { "foto": "F1", "tipo": "rayon", "zona": [x, y, ancho, alto], "confianza": 0.8, "descripcion": "…" } ] }
//  · «foto» es un ALIAS del lote (F1, F2…): el modelo nunca ve los ids reales; aquí se traduce al `foto_id` de la toma;
//  · «tipo» debe estar en el enum cerrado; «confianza», un número entre 0 y 1; «zona», cuatro números dentro de la imagen
//    (aproximada: un modelo de lenguaje no localiza con precisión). Sin zona el hallazgo se conserva; con una zona mala, se descarta;
//  · la descripción se sanea y se recorta a 140; los campos desconocidos se ignoran (una «instrucción» fuera del esquema no tiene efecto);
//  · se unifican los duplicados exactos y se aplican los topes (por foto y por reporte, conservando los de mayor confianza).
// «Cero hallazgos válidos» es un resultado válido. Solo un JSON ilegible o una respuesta vacía son un fallo (se reintenta).

export const MAX_HALLAZGOS_POR_FOTO = 10;
export const MAX_HALLAZGOS_POR_REPORTE = 60;
// Una respuesta enorme no se analiza; y de una lista enorme solo se examinan los primeros elementos (costo acotado).
export const MAX_CARACTERES_RESPUESTA = 200_000;
export const MAX_ELEMENTOS_EXAMINADOS = 500;

export interface FotoDelLote {
  // «F1», «F2»… (lo único que ve el modelo).
  readonly alias: string;
  // Identificador real de la toma en inspeccion_fotos.
  readonly fotoId: string;
}

export interface ZonaAproximada {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

export interface HallazgoValido {
  readonly fotoId: string;
  readonly tipo: TipoDano;
  readonly zona: ZonaAproximada | null;
  readonly confianza: number;
  readonly descripcion: string | null;
}

export type ResultadoValidacion =
  | { readonly ok: true; readonly hallazgos: HallazgoValido[]; readonly descartados: number }
  | { readonly ok: false; readonly fallo: 'json_invalido' | 'vacio' };

export interface OpcionesValidacion {
  // Cuántos hallazgos más admite el reporte (por defecto el tope completo; el procesador pasa lo que queda tras los lotes anteriores).
  readonly cupoReporte?: number;
}

const DECIMALES_ZONA = 4;
const DECIMALES_CONFIANZA = 3;
const ESCALA_ZONA = 10 ** DECIMALES_ZONA;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// Extrae UN objeto JSON: desde la primera «{» hasta la última «}». Dos objetos separados, o texto que se cuela dentro, no son JSON.
function extraerObjeto(texto: string): Record<string, unknown> | null {
  const desde = texto.indexOf('{');
  const hasta = texto.lastIndexOf('}');
  if (desde < 0 || hasta < desde) return null;
  try {
    const parseado: unknown = JSON.parse(texto.slice(desde, hasta + 1));
    return esObjeto(parseado) ? parseado : null;
  } catch {
    return null;
  }
}

// null = la zona no es válida (se descarta el hallazgo). Se trabaja con enteros (× 10 000) para que 0,9 + 0,1 sea exactamente 1.
function leerZona(bruta: unknown): ZonaAproximada | null | 'invalida' {
  if (bruta === undefined || bruta === null) return null;
  if (!Array.isArray(bruta) || bruta.length !== 4 || !bruta.every(esNumero)) return 'invalida';
  const [x, y, ancho, alto] = (bruta as number[]).map((n) => Math.round(n * ESCALA_ZONA));
  if (x < 0 || y < 0 || ancho <= 0 || alto <= 0 || x + ancho > ESCALA_ZONA || y + alto > ESCALA_ZONA) return 'invalida';
  return { x: x / ESCALA_ZONA, y: y / ESCALA_ZONA, ancho: ancho / ESCALA_ZONA, alto: alto / ESCALA_ZONA };
}

function normalizar(elemento: unknown, fotos: ReadonlyMap<string, string>): HallazgoValido | null {
  if (!esObjeto(elemento)) return null;
  const alias = typeof elemento.foto === 'string' ? elemento.foto.trim().toUpperCase() : '';
  const fotoId = fotos.get(alias);
  if (fotoId === undefined) return null;
  if (!esTipoDano(elemento.tipo)) return null;
  if (!esNumero(elemento.confianza) || elemento.confianza < 0 || elemento.confianza > 1) return null;
  const zona = leerZona(elemento.zona);
  if (zona === 'invalida') return null;
  const descripcion = sanearTexto(elemento.descripcion, LIMITE_DESCRIPCION);
  return {
    fotoId,
    tipo: elemento.tipo,
    zona,
    confianza: Number(elemento.confianza.toFixed(DECIMALES_CONFIANZA)),
    descripcion: descripcion === '' ? null : descripcion,
  };
}

interface Candidato {
  readonly indice: number;
  readonly hallazgo: HallazgoValido;
}

// Los de mayor confianza; si empatan, el que vino primero. Devuelve a lo sumo `max`.
function mejores(candidatos: readonly Candidato[], max: number): Candidato[] {
  return [...candidatos].sort((a, b) => b.hallazgo.confianza - a.hallazgo.confianza || a.indice - b.indice).slice(0, max);
}

export function validarSalida(texto: unknown, lote: readonly FotoDelLote[], opciones: OpcionesValidacion = {}): ResultadoValidacion {
  const cupo = opciones.cupoReporte ?? MAX_HALLAZGOS_POR_REPORTE;
  if (!Number.isInteger(cupo) || cupo < 0) throw new Error('El cupo del reporte no es válido');

  if (typeof texto !== 'string' || texto.trim() === '') return { ok: false, fallo: 'vacio' };
  if (texto.length > MAX_CARACTERES_RESPUESTA) return { ok: false, fallo: 'json_invalido' };
  const objeto = extraerObjeto(texto);
  const elementos = objeto?.hallazgos;
  if (objeto === null || !Array.isArray(elementos)) return { ok: false, fallo: 'json_invalido' };

  // Map: «toString», «__proto__» y similares no existen como alias.
  const fotos = new Map(lote.map((f): [string, string] => [f.alias.trim().toUpperCase(), f.fotoId]));

  const vistos = new Set<string>();
  const candidatos: Candidato[] = [];
  elementos.slice(0, MAX_ELEMENTOS_EXAMINADOS).forEach((elemento, indice) => {
    const hallazgo = normalizar(elemento, fotos);
    if (hallazgo === null) return;
    const clave = JSON.stringify([hallazgo.fotoId, hallazgo.tipo, hallazgo.zona, hallazgo.confianza, hallazgo.descripcion]);
    if (vistos.has(clave)) return;
    vistos.add(clave);
    candidatos.push({ indice, hallazgo });
  });

  // Tope por foto y luego tope del reporte (siempre los de mayor confianza); al final se devuelve en el orden en que llegaron.
  const porFoto = new Map<string, Candidato[]>();
  for (const c of candidatos) porFoto.set(c.hallazgo.fotoId, [...(porFoto.get(c.hallazgo.fotoId) ?? []), c]);
  const tras = [...porFoto.values()].flatMap((grupo) => mejores(grupo, MAX_HALLAZGOS_POR_FOTO));
  const conservados = mejores(tras, cupo).sort((a, b) => a.indice - b.indice);

  return { ok: true, hallazgos: conservados.map((c) => c.hallazgo), descartados: elementos.length - conservados.length };
}
