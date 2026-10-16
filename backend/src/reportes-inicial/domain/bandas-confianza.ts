// HU15 — Bandas de confianza (RH15-17). La «confianza» que da un modelo de lenguaje NO está calibrada: nunca se muestra como un
// porcentaje exacto, solo como una banda. El número queda en la base (reporte_hallazgos.confianza) para que la HU26 lo consuma; al
// conductor le llega solo la banda y al cliente, nada.
//
// ÚNICO lugar de los umbrales. SON PROVISIONALES hasta calibrarlos con la prueba comparativa de modelos (T43): al calibrar, se
// ajustan aquí, se actualizan las pruebas de bordes y se quita la marca de lo calibrado.

export const UMBRAL_BAJA = 0.4;
export const UMBRAL_ALTA = 0.75;
export const PROVISIONALES = true;

export const BANDAS = ['baja', 'media', 'alta'] as const;
export type BandaConfianza = (typeof BANDAS)[number];

export const TEXTO_BANDA: Readonly<Record<BandaConfianza, string>> = Object.freeze({
  baja: 'Confianza baja',
  media: 'Confianza media',
  alta: 'Confianza alta',
});

// baja < 0,4 ≤ media < 0,75 ≤ alta. Un valor fuera de 0–1, no finito o que no sea un número no tiene banda (null).
export function bandaDeConfianza(confianza: number): BandaConfianza | null {
  if (typeof confianza !== 'number' || !Number.isFinite(confianza) || confianza < 0 || confianza > 1) return null;
  if (confianza < UMBRAL_BAJA) return 'baja';
  if (confianza < UMBRAL_ALTA) return 'media';
  return 'alta';
}
