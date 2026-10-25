// Tipos de preparar-pares-hu19.mjs (solo para que su prueba compile con `tsc --noEmit`).
export const UUID: RegExp;
export class ErrorPreparacion extends Error {}
export function validarEntrada(argv: string[]): { id: string; carpeta: string };
export function nombreDeCaso(servicioId: string): string;
export function nombresDePar(angulo: unknown): { inicial: string; final: string };
export interface FilaComparativo {
  angulo: string;
  resultado: string;
  foto_inicial_id: string | null;
  foto_final_id: string | null;
}
export function paresComparables(filas: FilaComparativo[] | null | undefined): FilaComparativo[];
export function manifiestoBorrador(angulos: string[]): { pares: Array<{ angulo: string; inicial: string; final: string; diferencias: never[]; etiquetas: never[] }> };
export function prepararPares(args: {
  admin: unknown;
  servicioId: string;
  destino: string;
  escribir?: (ruta: string, datos: Buffer | string) => void;
  existe?: (ruta: string) => boolean;
  crear?: (ruta: string, opciones?: { recursive: boolean }) => unknown;
}): Promise<{ pares: number; carpeta: string }>;
