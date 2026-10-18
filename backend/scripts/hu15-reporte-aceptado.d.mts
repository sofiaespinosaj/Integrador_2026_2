// Tipos de hu15-reporte-aceptado.mjs (solo para que sus pruebas compilen con `tsc --noEmit`).
export const BUCKET: string;
export const OBLIGATORIOS: string[];
export function fotoDeRelleno(jpeg: unknown, semilla?: number): Buffer;
export function borrarObjetosDeInspecciones(args: { admin: unknown; servicios: Set<string>; inspecciones: Iterable<string>; nota: (texto: string) => void }): Promise<void>;
export function contarObjetos(args: { admin: unknown; inspecciones: Iterable<string> }): Promise<number>;
export interface CuentaDePrueba {
  token: string;
}
export function dejarReporteAceptado(args: {
  admin: unknown;
  http_: (metodo: string, ruta: string, opciones?: { token?: string; cuerpo?: unknown }) => Promise<{ status: number; body?: any }>;
  jpeg: unknown;
  rastro: { inspecciones: string[] };
  nota?: (texto: string) => void;
  cliente: CuentaDePrueba;
  conductor: CuentaDePrueba;
  servicioId: string;
}): Promise<{ inspeccionId: string; reporteId: string }>;
