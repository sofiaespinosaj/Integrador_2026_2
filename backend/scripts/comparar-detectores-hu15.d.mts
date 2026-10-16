// Tipos de comparar-detectores-hu15.mjs (solo para que su prueba compile con `tsc --noEmit`).
export const TIPOS: string[];
export const UMBRAL_CONTENCION: number;
export const CRITERIO: { readonly minimoDetectadosPct: number; readonly minimoLotesValidosPct: number; readonly maximoFalsosPositivosConfianzaBaja: number };
export const LIMITES_ENTRADA: { readonly maxCasos: number; readonly maxFotosPorCaso: number; readonly maxFotosTotal: number; readonly maxBytesFoto: number; readonly maxDanosPorFoto: number };
export class ErrorComparativa extends Error {}

export interface Zona {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}
export interface DanoMarcado {
  tipo: string;
  zona: [number, number, number, number];
}
export interface FotoMarcada {
  archivo: string;
  angulo: string;
  danos: DanoMarcado[];
}
export interface Manifiesto {
  dano: boolean;
  fotos: FotoMarcada[];
}
export interface Hallazgo {
  fotoId: string;
  tipo: string;
  zona: Zona | null;
  confianza: number;
}
export interface EvaluacionCaso {
  danos: Array<{ foto: string; tipo: string; detectado: boolean; localizado: boolean; iou: number | null }>;
  falsosPositivos: Array<{ banda: string }>;
  noCoincidentes: number;
}
export interface LoteMedido {
  ok: boolean;
  causa?: string;
  tokens: number;
  ms: number;
}
export interface Resumen {
  modelo: string;
  danosTotal: number;
  danosDetectados: number;
  detectadosPct: number | null;
  localizados: number;
  localizadosPctDeDetectados: number | null;
  iouPromedio: number | null;
  falsosPositivosSinDanos: { total: number; baja: number; media: number; alta: number };
  noCoincidentes: number;
  lotes: { total: number; validos: number; invalidos: number; validosPct: number | null; causas: Record<string, number> };
  tokens: number;
  costoPorServicioUsd: number | null;
  msPorServicio: number | null;
}
export interface Decision {
  pasaCalidad: boolean;
  pasaPrivacidad: boolean;
  motivos: string[];
  veredicto: 'apto' | 'no_apto_calidad' | 'no_apto_privacidad';
}

export function carpetaDentroDelRepo(carpeta: string, raizRepo: string): boolean;
export function rechazarCarpetaDelRepo(carpeta: string, raizRepo: string): void;
export function zonaDeArreglo(z: [number, number, number, number]): Zona;
export function validarManifiesto(m: unknown, nombreCaso?: string): Manifiesto;
export function iou(a: Zona, b: Zona): number;
export function contencion(detectada: Zona, real: Zona): number;
export function evaluarCaso(args: { caso: Manifiesto; hallazgos: Hallazgo[]; bandaDe?: (confianza: number) => string }): EvaluacionCaso;
export function costoUsd(tokens: number, precioUsdPorMillon: number): number | null;
export function resumir(args: { modelo: string; evaluaciones: EvaluacionCaso[]; lotes: LoteMedido[]; servicios: number; precioUsdPorMillon: number }): Resumen;
export function decidir(resumen: Resumen, opciones?: { privacidadVerificada?: boolean }): Decision;
export function recomendar(resultados: Array<{ resumen: Resumen; decision: Decision }>): { modelo: string | null; texto: string };
export function leerEtiquetas(argumento: string | undefined): string[];
export function variablesDe(etiqueta: string): { baseUrl: string; modelo: string; llave: string; precio: string; privacidad: string };
export function configuracionDe(
  etiqueta: string,
  env: Record<string, string | undefined>,
): { etiqueta: string; completa: boolean; faltan: string[]; problemas: string[]; baseUrl: string; modelo: string; llave: string; precioUsdPorMillon: number; privacidadVerificada: boolean };
export function leerCasos(carpeta: string): Array<Manifiesto & { nombre: string; ruta: string }>;
export function resumenDiagnostico(texto: unknown): Array<{ tipo: string; zona: number[] | null }>;
