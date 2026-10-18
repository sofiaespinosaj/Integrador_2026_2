// Tipos de descargar-fotos-inspeccion-hu15.mjs (solo para que su prueba compile con `tsc --noEmit`).
export const UUID: RegExp;
export class ErrorDescarga extends Error {}
export function validarEntrada(argv: string[]): { id: string; carpeta: string };
export function nombresDeArchivo(angulos: unknown[]): string[];
export function manifiestoBorrador(angulos: unknown[], nombres: string[]): { dano: boolean; fotos: Array<{ archivo: string; angulo: string; danos: never[] }> };
