// Tipos de comparar-pares-hu19.mjs (solo para que su prueba compile con `tsc --noEmit`).
export class ErrorComparativa extends Error {}
export function rechazarCarpetaDelRepo(carpeta: string, raizRepo: string): void;

export const TIPOS: string[];
export const ETIQUETAS_VALIDAS: string[];
export const UMBRALES_POR_DEFECTO: { readonly minDeteccionPct: number; readonly maxFalsosPositivosPct: number; readonly minValidasPct: number };
export const LIMITES_ENTRADA: { readonly maxCasos: number; readonly maxParesPorCaso: number; readonly maxParesTotal: number; readonly maxBytesFoto: number; readonly maxDiferenciasPorPar: number };
export const TOKENS_PEOR_CASO_POR_PAR: number;

export interface ParMarcado {
  angulo: string;
  inicial: string;
  final: string;
  diferencias: Array<{ tipo: string }>;
  etiquetas: string[];
}
export interface CasoLeido {
  nombre: string;
  ruta: string;
  pares: ParMarcado[];
}
export function validarManifiesto(bruto: unknown, nombreCaso: string): ParMarcado[];
export function leerCasos(carpeta: string): CasoLeido[];

export interface Umbrales {
  minDeteccionPct: number;
  maxFalsosPositivosPct: number;
  minValidasPct: number;
}
export interface Argumentos {
  carpeta: string;
  dist: string;
  reales: boolean;
  maximo: number;
  precio: number | null;
  umbrales: Umbrales;
}
export function leerArgumentos(argv: string[]): Argumentos;

export interface ResultadoLlamada {
  ok: boolean;
  causa?: string;
  diferencias: Array<{ tipo: string; confianza: number }>;
  tokens: number;
  ms: number;
}
export interface Evaluacion {
  angulo: string;
  etiquetas: string[];
  valido: boolean;
  cambioReal: boolean;
  detectado: boolean;
  tipoCoincide: boolean;
  falsoPositivo: boolean;
  falsoPositivoConfianzaAlta: boolean;
  tokens: number;
  ms: number;
}
export function evaluarPar(par: ParMarcado, resultado: ResultadoLlamada): Evaluacion;

export interface Resumen {
  pares: number;
  conCambioReal: number;
  detectados: number;
  deteccionPct: number | null;
  tipoCoincideDeLosDetectados: number;
  sinCambio: number;
  falsosPositivos: number;
  falsosPositivosPct: number | null;
  falsosPositivosConfianzaAlta: number;
  respuestasValidas: number;
  validasPct: number | null;
  tokens: number;
  msPromedio: number;
  costoUsd: number | null;
  porEtiqueta: Record<string, { pares: number; falsosPositivos: number; falsosPositivosPct: number | null }>;
}
export function costoUsd(tokens: number, precioUsdPorMillon: number | null | undefined): number | null;
export function resumir(evaluaciones: Evaluacion[], precioUsdPorMillon?: number | null): Resumen;
export function decidirVeredicto(resumen: Resumen, umbrales?: Umbrales): { veredicto: 'apto' | 'no_apto' | 'incompleto' | 'sin_datos'; motivos: string[] };
export function estadoPrivacidad(env: Record<string, string | undefined>): 'verificada' | 'no_verificada';
export function lineasDeInforme(resumen: Resumen, decision: { veredicto: string; motivos: string[] }, privacidad: string): string[];
export function planDeEjecucion(casos: CasoLeido[]): { casos: number; pares: number; llamadas: number; tokensMaximos: number };
export function medirPar(args: {
  comparar: (entrada: { par: { inicial: Buffer; final: Buffer }; versionPrompt: string }) => Promise<{ ok: boolean; causa?: string; textoRespuesta?: string; tokens?: number }>;
  validar: (texto: string) => { ok: boolean; fallo?: string; diferencias?: Array<{ tipo: string; confianza: number }> };
  jpegInicial: Buffer;
  jpegFinal: Buffer;
  versionPrompt: string;
  ahora?: () => number;
}): Promise<ResultadoLlamada>;
