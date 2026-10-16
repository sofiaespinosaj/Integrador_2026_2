import { conteoObligatorios } from './inspeccion';
import type { VistaInspeccion } from './tipos';

// HU13 · T53 — Avance resumido de la inspección para la tarjeta del conductor: cuántas fotos obligatorias están confirmadas y si
// la inspección ya se cerró. Sale de la misma lectura (GET) que usa la pantalla de inspección; no inventa nada. Sin ángulos
// obligatorios (total 0) no hay avance que mostrar: devuelve null en vez de una cuenta «0/0».
export interface AvanceInspeccion {
  confirmados: number;
  total: number;
  cerrada: boolean;
}

export function avanceDeVista(
  vista: VistaInspeccion | null | undefined,
): AvanceInspeccion | null {
  if (!vista || !Array.isArray(vista.angulos)) return null;
  const { confirmados, total } = conteoObligatorios(vista);
  if (total === 0) return null;
  return { confirmados, total, cerrada: vista.cerrada === true };
}
