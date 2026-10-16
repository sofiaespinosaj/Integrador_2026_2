export function estaDentroDe(carpeta: string, raiz: string): boolean;
export function esperadoPorNombre(nombre: unknown): 'buena' | 'mala' | null;
export function reducirRGBA(
  datos: ArrayLike<number>,
  ancho: number,
  alto: number,
  ladoLargo: number,
): { datos: ArrayLike<number>; ancho: number; alto: number };
export function resumirNitidez(
  filas: ReadonlyArray<{ esperado: 'buena' | 'mala' | null; nitidez: number | null }>,
): { buenas: number; malas: number; minBuenas: number | null; maxMalas: number | null; separables: boolean; sugerido: number | null };
