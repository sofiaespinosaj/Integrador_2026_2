import { leerCelda, zonaDeCelda, type CeldaIa } from './celdas.js';
import { LIMITE_DESCRIPCION, sanearTexto } from './saneador-texto.js';
import { esTipoDano, type TipoDano } from './tipos-dano.js';

// HU15 — Validador de la salida del modelo de visión (RH15-14, RH15-14b, RH15-15, RH15-16). PURO: sin base ni red.
//
// La salida de un modelo de lenguaje es DATO NO CONFIABLE. Aquí se exige un esquema estricto y se DESCARTA lo que no encaje, sin tumbar
// el resto (tabla de casos V1–V17 de requirements.md):
//   { "hallazgos": [ { "foto": "F1", "tipo": "rayon", "zona": [x, y, ancho, alto], "confianza": 0.8, "descripcion": "…" } ] }
//  · «foto» es un ALIAS del lote (F1, F2…): el modelo nunca ve los ids reales; aquí se traduce al `foto_id` de la toma;
//  · «tipo» debe estar en el enum cerrado; «confianza», un número entre 0 y 1; «celda», una de las 9 celdas de una cuadrícula 3×3 de la imagen
//    (un modelo de lenguaje no localiza con coordenadas): el servidor la convierte a la zona que guarda la base. Una celda ausente o inválida, o una
//    «zona» numérica del formato anterior, NO descarta el hallazgo: queda sin zona y se cuenta como ubicación ignorada;
//  · la descripción se sanea y se recorta a 140; los campos desconocidos se ignoran (una «instrucción» fuera del esquema no tiene efecto);
//  · se unifican los duplicados exactos y se aplican los topes (por foto y por reporte, conservando los de mayor confianza);
//  · se cuenta POR QUÉ se descarta cada hallazgo (RH15-80): solo números, nunca contenido.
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
  // La celda que dijo el modelo y la zona que sale de ella; null las dos si no se pudo ubicar.
  readonly celda: CeldaIa | null;
  readonly zona: ZonaAproximada | null;
  readonly confianza: number;
  readonly descripcion: string | null;
}

export type ResultadoValidacion =
  | {
      readonly ok: true;
      readonly hallazgos: HallazgoValido[];
      readonly descartados: number;
      // Por qué se descartó cada uno (la suma es exactamente `descartados`) y cuántos hallazgos conservados quedaron sin ubicación.
      readonly descartadosPorMotivo: MotivosDescarte;
      readonly ubicacionesIgnoradas: number;
    }
  | { readonly ok: false; readonly fallo: 'json_invalido' | 'vacio' };

export interface MotivosDescarte {
  foto: number;
  tipo: number;
  confianza: number;
  // El elemento ni siquiera es un objeto.
  forma: number;
  duplicado: number;
  // Tope por foto, tope del reporte o más elementos de los que se examinan.
  tope: number;
}

export interface OpcionesValidacion {
  // Cuántos hallazgos más admite el reporte (por defecto el tope completo; el procesador pasa lo que queda tras los lotes anteriores).
  readonly cupoReporte?: number;
}

const DECIMALES_CONFIANZA = 3;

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

type Normalizado = { readonly hallazgo: HallazgoValido } | { readonly motivo: 'foto' | 'tipo' | 'confianza' | 'forma' };

function normalizar(elemento: unknown, fotos: ReadonlyMap<string, string>): Normalizado {
  if (!esObjeto(elemento)) return { motivo: 'forma' };
  const alias = typeof elemento.foto === 'string' ? elemento.foto.trim().toUpperCase() : '';
  const fotoId = fotos.get(alias);
  if (fotoId === undefined) return { motivo: 'foto' };
  if (!esTipoDano(elemento.tipo)) return { motivo: 'tipo' };
  if (!esNumero(elemento.confianza) || elemento.confianza < 0 || elemento.confianza > 1) return { motivo: 'confianza' };
  // La ubicación NUNCA descarta el hallazgo: una celda ausente o inválida (o una «zona» numérica del formato anterior, que se ignora) lo deja sin zona.
  const celda = leerCelda(elemento.celda);
  const descripcion = sanearTexto(elemento.descripcion, LIMITE_DESCRIPCION);
  return {
    hallazgo: {
      fotoId,
      tipo: elemento.tipo,
      celda,
      zona: celda === null ? null : zonaDeCelda(celda),
      confianza: Number(elemento.confianza.toFixed(DECIMALES_CONFIANZA)),
      descripcion: descripcion === '' ? null : descripcion,
    },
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

  const motivos: MotivosDescarte = { foto: 0, tipo: 0, confianza: 0, forma: 0, duplicado: 0, tope: 0 };
  const vistos = new Set<string>();
  const candidatos: Candidato[] = [];
  elementos.slice(0, MAX_ELEMENTOS_EXAMINADOS).forEach((elemento, indice) => {
    const normalizado = normalizar(elemento, fotos);
    if ('motivo' in normalizado) {
      motivos[normalizado.motivo]++;
      return;
    }
    const { hallazgo } = normalizado;
    const clave = JSON.stringify([hallazgo.fotoId, hallazgo.tipo, hallazgo.celda, hallazgo.confianza, hallazgo.descripcion]);
    if (vistos.has(clave)) {
      motivos.duplicado++;
      return;
    }
    vistos.add(clave);
    candidatos.push({ indice, hallazgo });
  });

  // Tope por foto y luego tope del reporte (siempre los de mayor confianza); al final se devuelve en el orden en que llegaron.
  const porFoto = new Map<string, Candidato[]>();
  for (const c of candidatos) porFoto.set(c.hallazgo.fotoId, [...(porFoto.get(c.hallazgo.fotoId) ?? []), c]);
  const tras = [...porFoto.values()].flatMap((grupo) => mejores(grupo, MAX_HALLAZGOS_POR_FOTO));
  const conservados = mejores(tras, cupo).sort((a, b) => a.indice - b.indice);

  const descartados = elementos.length - conservados.length;
  // Lo que no es forma, foto, tipo, confianza ni duplicado y aun así no se conservó es un tope (por foto, por reporte o elementos sin examinar).
  motivos.tope = descartados - (motivos.foto + motivos.tipo + motivos.confianza + motivos.forma + motivos.duplicado);
  const hallazgos = conservados.map((c) => c.hallazgo);
  return { ok: true, hallazgos, descartados, descartadosPorMotivo: motivos, ubicacionesIgnoradas: hallazgos.filter((h) => h.celda === null).length };
}
