import type { InspeccionesRepositorio, InspeccionRegistro } from './inspecciones.repositorio.js';
import { construirVistaFinal, type VistaInspeccionFinal } from './vista-inspeccion-final.js';

// HU18 — Reúne lo que necesita la vista de la inspección FINAL (tomas, excepciones y la base de la inspección inicial cerrada) y la
// construye. Las horas (D19) solo se piden para el administrador.
export async function cargarVistaFinal(
  repositorio: InspeccionesRepositorio,
  servicioId: string,
  inspeccion: InspeccionRegistro | null,
  conHitos = false,
): Promise<VistaInspeccionFinal> {
  const [tomas, excepciones, angulosConBaseInicial, hitos] = await Promise.all([
    inspeccion ? repositorio.listarTomas(inspeccion.id) : Promise.resolve([]),
    inspeccion ? repositorio.listarExcepciones(inspeccion.id) : Promise.resolve([]),
    repositorio.listarAngulosConBaseInicial(servicioId),
    conHitos ? repositorio.obtenerHitos(servicioId) : Promise.resolve(undefined),
  ]);
  return construirVistaFinal({ servicioId, inspeccion, tomas, excepciones, angulosConBaseInicial, hitos });
}
