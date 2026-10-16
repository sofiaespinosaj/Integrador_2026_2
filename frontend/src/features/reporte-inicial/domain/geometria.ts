import { ubicacionAproximada } from './textos';

// HU15 · T34 · RH15-68 — Geometría de la zona APROXIMADA sobre la foto. Pura: pasa el cuadro normalizado (0–1) a píxeles y ubica su rótulo sin salirse de la
// foto. Una zona inválida o una foto sin tamaño no se dibuja (null).
interface ZonaEntrada {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface RectanguloPx {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const decimas = (n: number) => Math.round(n * 10) / 10;
const tamanoValido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

export function rectanguloEnPixeles(zona: unknown, anchoFoto: number, altoFoto: number): RectanguloPx | null {
  if (!tamanoValido(anchoFoto) || !tamanoValido(altoFoto) || ubicacionAproximada(zona) === null) return null;
  const { x, y, ancho, alto } = zona as ZonaEntrada;
  return { x: decimas(x * anchoFoto), y: decimas(y * altoFoto), ancho: decimas(ancho * anchoFoto), alto: decimas(alto * altoFoto) };
}

// Aire entre el rótulo y el borde de la zona o de la foto.
const MARGEN = 2;
// El rótulo no arranca más a la derecha que este porcentaje del ancho, para que su texto quepa dentro de la foto.
const MAXIMO_IZQUIERDA = 0.4;

export function posicionRotulo(zona: unknown, anchoFoto: number, altoFoto: number, altoRotulo: number): { izquierda: number; arriba: number } | null {
  const r = rectanguloEnPixeles(zona, anchoFoto, altoFoto);
  if (!r) return null;
  const izquierda = Math.min(r.x, decimas(anchoFoto * MAXIMO_IZQUIERDA));
  // Encima de la zona si cabe; si no, dentro de ella, bajo su borde superior.
  const encima = decimas(r.y - altoRotulo);
  return { izquierda, arriba: encima >= 0 ? encima : MARGEN };
}
