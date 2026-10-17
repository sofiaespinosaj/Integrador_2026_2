import type { ZonaAproximada } from './validador-salida.js';

// HU15 — Zona que manda una PERSONA (el conductor o el cliente) al agregar un hallazgo: un objeto { x, y, ancho, alto } con números dentro de
// la imagen (0–1). Es una zona APROXIMADA, no un recuadro exacto. Misma regla que el CHECK de reporte_hallazgos (migración A) y que el
// validador de la salida del modelo (que recibe la zona como arreglo): se trabaja con enteros (× 10 000) para que 0,9 + 0,1 sea exactamente 1.
//
// Devuelve null si no hay zona (válido: el hallazgo se guarda sin ubicar), la zona redondeada a 4 decimales, o 'invalida'.
const ESCALA = 10_000;

export function leerZonaObjeto(bruta: unknown): ZonaAproximada | null | 'invalida' {
  if (bruta === undefined || bruta === null) return null;
  if (typeof bruta !== 'object' || Array.isArray(bruta)) return 'invalida';
  const { x, y, ancho, alto } = bruta as Record<string, unknown>;
  const numeros = [x, y, ancho, alto];
  if (!numeros.every((n): n is number => typeof n === 'number' && Number.isFinite(n))) return 'invalida';
  const [ex, ey, eancho, ealto] = numeros.map((n) => Math.round((n as number) * ESCALA)) as [number, number, number, number];
  if (ex < 0 || ey < 0 || eancho <= 0 || ealto <= 0 || ex + eancho > ESCALA || ey + ealto > ESCALA) return 'invalida';
  return { x: ex / ESCALA, y: ey / ESCALA, ancho: eancho / ESCALA, alto: ealto / ESCALA };
}
