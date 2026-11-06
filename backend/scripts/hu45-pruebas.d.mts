export const DOMINIO: string;
export const PREFIJO: string;
export class ErrorSeguridad extends Error {}
export const prefijoCorreo: (corrida: string) => string;
export const correoDe: (corrida: string, n: number) => string;
export function evaluarCuentaDePrueba(entrada: {
  id: unknown;
  usuario: { id?: string; email?: string; app_metadata?: { hu45_prueba?: unknown } } | null | undefined;
  creadas: Set<string>;
  corrida: unknown;
}): boolean;
export function esRestoPropio(usuario: { email?: string; app_metadata?: { hu45_prueba?: unknown } } | null | undefined): boolean;
export const DOCUMENTOS_DE_REGISTRO: Record<'cliente' | 'conductor' | 'lavadero', string[]>;
export function cuerpoAvisoPendiente(accion: 'enviar mensajes' | 'ver el chat'): { statusCode: number; message: string; code: string };
export function mismoCuerpo(a: unknown, b: unknown): boolean;
