import { etiquetaTipoDano, textoBanda, ubicacionAproximada } from './textos';
import type { HallazgoVista } from './tipos';

// HU15 · T34 · RH15-63, RH15-65, RH15-68 — Los textos de cada hallazgo y la numeración que une la zona dibujada sobre la foto con su fila en la lista. La
// LISTA es la alternativa en texto para quien no ve el dibujo: dice lo mismo que la zona (qué daño, en qué parte aproximada de la foto, con qué
// confianza y en qué estado). PURO, en español, sin NaN/undefined/null.

export const TEXTO_SIN_HALLAZGOS = 'No hay daños registrados en este reporte.';
export const TEXTO_SIN_ZONA = 'Sin zona marcada';

export interface HallazgoNumerado {
  numero: number;
  hallazgo: HallazgoVista;
}

// El número es el lugar en la lista completa: el mismo en la foto y en la fila.
export const numerarHallazgos = (hallazgos: readonly HallazgoVista[]): HallazgoNumerado[] => hallazgos.map((hallazgo, i) => ({ numero: i + 1, hallazgo }));

export const hallazgosDeFoto = (numerados: readonly HallazgoNumerado[], fotoId: string): HallazgoNumerado[] => numerados.filter((n) => n.hallazgo.fotoId === fotoId);

export function etiquetaEstadoHallazgo(estado: unknown, origen?: unknown): string {
  switch (estado) {
    case 'propuesto':
      return 'Por revisar';
    case 'confirmado':
      return 'Confirmado';
    case 'descartado':
      return 'Descartado';
    case 'agregado_a_mano':
      return origen === 'cliente' ? 'Agregado por el cliente' : 'Agregado a mano';
    default:
      return 'Sin estado';
  }
}

// La banda «baja» se distingue SIN depender solo del color (RH15-68): con un rótulo y un ícono propios.
export const esBajaConfianza = (h: Pick<HallazgoVista, 'banda'>): boolean => h.banda === 'baja';

export const tituloHallazgo = (h: Pick<HallazgoVista, 'etiquetaTipo'>, numero: number): string => `${numero}. ${etiquetaTipoDano(h.etiquetaTipo)}`;

export function ubicacionDeHallazgo(h: Pick<HallazgoVista, 'zona'>): string {
  const lugar = ubicacionAproximada(h.zona);
  return lugar === null ? TEXTO_SIN_ZONA : `Zona aproximada: ${lugar}`;
}

// Lo que anuncia el lector de pantalla: EMPIEZA por el texto visible de la fila («número. tipo») y no repite lo que ya se lee aparte.
export function etiquetaAccesibleHallazgo(h: HallazgoVista, numero: number): string {
  const partes = [tituloHallazgo(h, numero), ubicacionDeHallazgo(h), textoBanda(h.banda), etiquetaEstadoHallazgo(h.estado, h.origen), h.noCoincide === true ? 'El cliente marcó que no coincide' : null];
  return partes.filter((p): p is string => p !== null).map((p) => `${p}.`).join(' ');
}

// Lo que anuncia el lector de pantalla para una foto con zonas: EMPIEZA por el nombre visible de la foto. Las zonas dibujadas se ocultan al lector;
// el detalle de cada hallazgo está en la lista.
export function etiquetaFoto(nombre: unknown, hallazgosMarcados: number): string {
  const titulo = typeof nombre === 'string' && nombre.trim() !== '' && !/^(null|undefined|nan)$/i.test(nombre.trim()) ? nombre.trim() : 'Foto';
  const n = Number.isInteger(hallazgosMarcados) && hallazgosMarcados > 0 ? hallazgosMarcados : 0;
  const marcados = n === 0 ? 'Sin hallazgos marcados' : n === 1 ? '1 hallazgo marcado' : `${n} hallazgos marcados`;
  return `${titulo}. ${marcados}. Los detalles están en la lista de hallazgos.`;
}
