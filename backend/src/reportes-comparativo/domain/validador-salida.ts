import { LIMITE_DESCRIPCION, sanearTexto } from '../../reportes-inicial/domain/saneador-texto.js';
import { esTipoDano, type TipoDano } from '../../reportes-inicial/domain/tipos-dano.js';

// HU19 — Validador de la salida del modelo de comparación (RH19-17, CA 7). PURO: sin base ni red. Mismo criterio que `validarSalida` de HU15,
// con el esquema de UN par (una llamada por ángulo):
//
//   { "diferencias": [ { "tipo": "rayon", "confianza": 0.8, "descripcion": "…" } ] }
//
// La salida de un modelo de lenguaje es DATO NO CONFIABLE: se exige el esquema, se DESCARTA lo que no encaje sin tumbar el resto, se sanea y
// recorta el texto, se unifican duplicados exactos y se aplican topes. Los campos desconocidos se ignoran: el modelo NO puede declarar
// «preexistente», categoría, enlaces ni estado (eso lo decide el conductor, D5). «Cero diferencias» es un resultado válido; solo un JSON
// ilegible o una respuesta vacía es un fallo (se reintenta). Se cuenta POR QUÉ se descarta cada elemento: solo números, nunca contenido.

export const MAX_DIFERENCIAS_POR_ANGULO = 10;
export const MAX_DIFERENCIAS_POR_REPORTE = 60;
// Una respuesta enorme no se analiza; y de una lista enorme solo se examinan los primeros elementos (costo acotado).
export const MAX_CARACTERES_RESPUESTA = 200_000;
export const MAX_ELEMENTOS_EXAMINADOS = 500;
const DECIMALES_CONFIANZA = 3;

export interface DiferenciaValida {
  readonly tipo: TipoDano;
  readonly confianza: number;
  readonly descripcion: string | null;
}

export interface MotivosDescarteComparativo {
  tipo: number;
  confianza: number;
  // El elemento ni siquiera es un objeto.
  forma: number;
  duplicado: number;
  // Tope por ángulo, tope del reporte o más elementos de los que se examinan.
  tope: number;
}

export type ResultadoValidacionComparativo =
  | { readonly ok: true; readonly diferencias: DiferenciaValida[]; readonly descartadas: number; readonly descartadasPorMotivo: MotivosDescarteComparativo }
  | { readonly ok: false; readonly fallo: 'json_invalido' | 'vacio' };

export interface OpcionesValidacionComparativo {
  // Cuántas diferencias más admite el reporte (por defecto el tope completo; el procesador pasa lo que queda tras los ángulos anteriores).
  readonly cupoReporte?: number;
}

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

type Normalizado = { readonly diferencia: DiferenciaValida } | { readonly motivo: 'tipo' | 'confianza' | 'forma' };

function normalizar(elemento: unknown): Normalizado {
  if (!esObjeto(elemento)) return { motivo: 'forma' };
  if (!esTipoDano(elemento.tipo)) return { motivo: 'tipo' };
  if (!esNumero(elemento.confianza) || elemento.confianza < 0 || elemento.confianza > 1) return { motivo: 'confianza' };
  const descripcion = sanearTexto(elemento.descripcion, LIMITE_DESCRIPCION);
  return {
    diferencia: {
      tipo: elemento.tipo,
      confianza: Number(elemento.confianza.toFixed(DECIMALES_CONFIANZA)),
      descripcion: descripcion === '' ? null : descripcion,
    },
  };
}

export function validarSalidaComparativo(texto: unknown, opciones: OpcionesValidacionComparativo = {}): ResultadoValidacionComparativo {
  const cupoReporte = opciones.cupoReporte ?? MAX_DIFERENCIAS_POR_REPORTE;
  if (!Number.isInteger(cupoReporte) || cupoReporte < 0) throw new Error('El cupo del reporte no es válido');

  if (typeof texto !== 'string' || texto.trim() === '') return { ok: false, fallo: 'vacio' };
  if (texto.length > MAX_CARACTERES_RESPUESTA) return { ok: false, fallo: 'json_invalido' };
  const objeto = extraerObjeto(texto);
  const elementos = objeto?.diferencias;
  if (objeto === null || !Array.isArray(elementos)) return { ok: false, fallo: 'json_invalido' };

  const motivos: MotivosDescarteComparativo = { tipo: 0, confianza: 0, forma: 0, duplicado: 0, tope: 0 };
  motivos.tope += Math.max(0, elementos.length - MAX_ELEMENTOS_EXAMINADOS);

  const vistos = new Set<string>();
  const candidatos: Array<{ indice: number; diferencia: DiferenciaValida }> = [];
  elementos.slice(0, MAX_ELEMENTOS_EXAMINADOS).forEach((elemento, indice) => {
    const n = normalizar(elemento);
    if ('motivo' in n) {
      motivos[n.motivo] += 1;
      return;
    }
    const clave = `${n.diferencia.tipo}|${n.diferencia.confianza}|${n.diferencia.descripcion ?? ''}`;
    if (vistos.has(clave)) {
      motivos.duplicado += 1;
      return;
    }
    vistos.add(clave);
    candidatos.push({ indice, diferencia: n.diferencia });
  });

  // Los de mayor confianza; si empatan, el que vino primero. A lo sumo el tope por ángulo y el cupo que le queda al reporte.
  const maximo = Math.min(MAX_DIFERENCIAS_POR_ANGULO, cupoReporte);
  const conservadas = [...candidatos]
    .sort((a, b) => b.diferencia.confianza - a.diferencia.confianza || a.indice - b.indice)
    .slice(0, maximo)
    .map((c) => c.diferencia);
  motivos.tope += candidatos.length - conservadas.length;

  const descartadas = motivos.tipo + motivos.confianza + motivos.forma + motivos.duplicado + motivos.tope;
  return { ok: true, diferencias: conservadas, descartadas, descartadasPorMotivo: motivos };
}
