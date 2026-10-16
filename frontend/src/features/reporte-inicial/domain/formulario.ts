import { TIPOS_DANO, type EntradaHallazgo, type TipoDano, type ZonaAproximada } from './tipos';

// HU15 · T35 · RH15-24, RH15-63 — El formulario «Agregar hallazgo» del conductor. PURO: la pantalla solo lo pinta.
//  · el tipo es del enum cerrado del backend (una prueba de contrato compara las etiquetas);
//  · la zona es APROXIMADA y se elige en una cuadrícula de 3 × 3 de botones grandes y accesibles (no se pide dibujar con el dedo: un modelo tampoco
//    localiza con precisión, así que la persona tampoco promete un cuadro exacto);
//  · el comentario es corto (el backend lo recorta a 280).

export const LIMITE_COMENTARIO = 280;

export const OPCIONES_TIPO: readonly { tipo: TipoDano; etiqueta: string }[] = [
  { tipo: 'rayon', etiqueta: 'Rayón' },
  { tipo: 'golpe', etiqueta: 'Golpe' },
  { tipo: 'abolladura', etiqueta: 'Abolladura' },
  { tipo: 'pieza_faltante', etiqueta: 'Pieza faltante' },
  { tipo: 'alteracion_pintura', etiqueta: 'Alteración de pintura' },
];

export interface CeldaFoto {
  fila: number;
  columna: number;
  // Texto visible del botón y descripción completa (la etiqueta accesible empieza por el texto visible).
  corto: string;
  largo: string;
}

export const CELDAS: readonly CeldaFoto[] = [
  { fila: 0, columna: 0, corto: 'Arriba izq.', largo: 'arriba a la izquierda' },
  { fila: 0, columna: 1, corto: 'Arriba', largo: 'arriba al centro' },
  { fila: 0, columna: 2, corto: 'Arriba der.', largo: 'arriba a la derecha' },
  { fila: 1, columna: 0, corto: 'Izquierda', largo: 'a la izquierda' },
  { fila: 1, columna: 1, corto: 'Centro', largo: 'al centro' },
  { fila: 1, columna: 2, corto: 'Derecha', largo: 'a la derecha' },
  { fila: 2, columna: 0, corto: 'Abajo izq.', largo: 'abajo a la izquierda' },
  { fila: 2, columna: 1, corto: 'Abajo', largo: 'abajo al centro' },
  { fila: 2, columna: 2, corto: 'Abajo der.', largo: 'abajo a la derecha' },
];

// Tres franjas que suman exactamente 1 (con 4 decimales, como el backend): 0 – 0,3333 – 0,6667 – 1.
const INICIOS = [0, 0.3333, 0.6667] as const;
const ANCHOS = [0.3333, 0.3334, 0.3333] as const;

export function zonaDeCelda(fila: number, columna: number): ZonaAproximada | null {
  if (!Number.isInteger(fila) || !Number.isInteger(columna) || fila < 0 || fila > 2 || columna < 0 || columna > 2) return null;
  return { x: INICIOS[columna]!, y: INICIOS[fila]!, ancho: ANCHOS[columna]!, alto: ANCHOS[fila]! };
}

export interface FormularioHallazgo {
  fotoId: string | null | undefined;
  tipo: string | null | undefined;
  celda: { fila: number; columna: number } | null;
  comentario: string;
}

export function validarFormularioHallazgo(f: FormularioHallazgo): { valido: boolean; error: string | null } {
  if (typeof f.fotoId !== 'string' || f.fotoId.trim() === '') return { valido: false, error: 'Elige la foto donde se ve el daño.' };
  if (typeof f.tipo !== 'string' || !(TIPOS_DANO as readonly string[]).includes(f.tipo)) return { valido: false, error: 'Elige el tipo de daño.' };
  if (f.celda !== null && zonaDeCelda(f.celda.fila, f.celda.columna) === null) return { valido: false, error: 'Elige la parte de la foto de nuevo.' };
  if (f.comentario.trim().length > LIMITE_COMENTARIO) return { valido: false, error: `El comentario puede tener hasta ${LIMITE_COMENTARIO} caracteres.` };
  return { valido: true, error: null };
}

// Lo que se manda al servidor; sin zona ni comentario cuando no se eligieron. Con un formulario inválido lanza: nunca se mandan datos a medias.
export function construirEntradaHallazgo(f: FormularioHallazgo): EntradaHallazgo {
  const { valido, error } = validarFormularioHallazgo(f);
  if (!valido) throw new Error(error ?? 'Formulario inválido');
  const zona = f.celda ? zonaDeCelda(f.celda.fila, f.celda.columna) : null;
  const comentario = f.comentario.trim();
  return {
    fotoId: f.fotoId as string,
    tipo: f.tipo as TipoDano,
    ...(zona ? { zona } : {}),
    ...(comentario !== '' ? { comentario } : {}),
  };
}

// La URL firmada de una foto dura 180 s: se renueva 30 s antes de que venza, con un temporizador (nunca con el reloj del teléfono) y sin bajar de 15 s
// (una URL de vida muy corta no provoca un bucle de peticiones). Un dato raro usa 60 s.
export function esperaParaRenovarUrlMs(expiraEnSegundos: unknown): number {
  if (typeof expiraEnSegundos !== 'number' || !Number.isFinite(expiraEnSegundos) || expiraEnSegundos <= 0) return 60_000;
  return Math.max(15_000, (expiraEnSegundos - 30) * 1000);
}
