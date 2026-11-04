export const DOMINIO: string;
export const PREFIJO: string;
export class ErrorSeguridad extends Error {}
export const prefijoCorreo: (corrida: string) => string;
export const correoDe: (corrida: string, n: number) => string;
export function evaluarCuentaDePrueba(entrada: {
  id: unknown;
  usuario: { id?: string; email?: string; app_metadata?: { hu44_prueba?: unknown } } | null | undefined;
  creadas: Set<string>;
  corrida: unknown;
}): boolean;
export function esRestoPropio(usuario: { email?: string; app_metadata?: { hu44_prueba?: unknown } } | null | undefined): boolean;
export function jpegDePrueba(opciones?: {
  ancho?: number;
  alto?: number;
  orientacion?: number | null;
  gps?: boolean;
  cola?: string | null;
  pesoMinimo?: number;
}): Buffer;
export const pngFalso: () => Buffer;
export const DOS_MB: number;
export function analizarArgumentosRetiro(
  argv: string[],
): { ok: true; usuario: string; motivo: string; confirmo: boolean } | { ok: false; error: string };
