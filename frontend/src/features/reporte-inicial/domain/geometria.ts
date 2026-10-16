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

const limitar = (n: number, minimo: number, maximo: number) => Math.min(Math.max(n, minimo), Math.max(minimo, maximo));

// La zona dibujada con un tamaño MÍNIMO (para que una zona diminuta se vea), centrada en la zona y sin salirse de la foto. null si la zona o la foto no valen.
export function rectanguloVisible(zona: unknown, anchoFoto: number, altoFoto: number, minimo: number): RectanguloPx | null {
  const r = rectanguloEnPixeles(zona, anchoFoto, altoFoto);
  if (!r) return null;
  const ancho = Math.max(r.ancho, Math.min(minimo, anchoFoto));
  const alto = Math.max(r.alto, Math.min(minimo, altoFoto));
  const x = limitar(r.x + r.ancho / 2 - ancho / 2, 0, anchoFoto - ancho);
  const y = limitar(r.y + r.alto / 2 - alto / 2, 0, altoFoto - alto);
  return { x: decimas(x), y: decimas(y), ancho: decimas(ancho), alto: decimas(alto) };
}

// El círculo con el número del hallazgo: centrado en la esquina superior izquierda de la zona visible, sin salirse de la foto.
export function posicionInsignia(zona: unknown, anchoFoto: number, altoFoto: number, tamano: number): { izquierda: number; arriba: number } | null {
  const r = rectanguloVisible(zona, anchoFoto, altoFoto, 28);
  if (!r) return null;
  return { izquierda: decimas(limitar(r.x - tamano / 2, 0, anchoFoto - tamano)), arriba: decimas(limitar(r.y - tamano / 2, 0, altoFoto - tamano)) };
}
