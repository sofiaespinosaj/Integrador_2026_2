// Tipos de servicio-prueba-hu15.mjs (solo para que su prueba compile con `tsc --noEmit`).
export class ErrorServicioPrueba extends Error {}
export const PREFIJO_MARCA: string;
export const LADO_LARGO_MAX: number;
export const MAX_BYTES_FOTO: number;

export function leerEntorno(env: Record<string, string | undefined>): { clienteCorreo: string; conductorCorreo: string; placa: string; api: string };
export function marcaDeServicio(nombreCarpeta: string): string;
export function nombreDeToma(archivo: string): string;

export interface TomaDePlantilla {
  id: string;
  obligatorio: boolean;
  orden: number;
}
export type AnalisisDeFoto = { ok: true; ancho: number; alto: number; limpio: Buffer; orientacionExif?: number | null } | { ok: false; codigo: string };
export function planearFotos(args: {
  archivos: Array<{ nombre: string; bytes: Buffer }>;
  plantilla: readonly TomaDePlantilla[];
  analizar: (bytes: Buffer) => AnalisisDeFoto;
}): { fotos: Array<{ angulo: string; limpio: Buffer; ancho: number; alto: number }>; opcionalesFaltantes: string[] };
export function correoCoincide(esperado: string, obtenido: string | null | undefined): boolean;
