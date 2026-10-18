import { etiquetaTipoDano, textoBanda, ubicacionAproximada } from './textos';
import type { FotoVista, HallazgoVista } from './tipos';

// HU15 · T34 · RH15-63, RH15-65, RH15-68 — Los textos de cada hallazgo y la numeración que une la zona dibujada sobre la foto con su fila en la lista. La
// LISTA es la alternativa en texto para quien no ve el dibujo: dice lo mismo que la zona (qué daño, en qué parte aproximada de la foto, con qué
// confianza y en qué estado). PURO, en español, sin NaN/undefined/null.

export const TEXTO_SIN_HALLAZGOS = 'No hay daños registrados en este reporte.';
// Debajo de UNA foto sin hallazgos (la lista por foto de la pantalla del conductor).
export const TEXTO_SIN_HALLAZGOS_FOTO = 'Sin hallazgos en esta foto.';
// Lo mismo, dicho al cliente.
export const TEXTO_SIN_DANOS_FOTO_CLIENTE = 'Tu conductor no encontró daños en esta foto.';
// Al inicio del reporte del conductor: la zona que marca la IA es aproximada (puede no coincidir con el daño); lo que vale es la descripción del hallazgo.
export const TEXTO_ZONAS_APROXIMADAS =
  'Las zonas marcadas por la IA son aproximadas y pueden no coincidir exactamente con el daño: indican en qué parte de la foto está. Para saber qué es y dónde, lee la descripción de cada hallazgo.';
// El aviso solo tiene sentido si la IA propuso algo (un reporte hecho a mano no lo lleva).
export const hayHallazgosDeIa = (hallazgos: readonly Pick<HallazgoVista, 'origen'>[] | null | undefined): boolean =>
  Array.isArray(hallazgos) && hallazgos.some((h) => h.origen === 'ia');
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

// El conductor ya lo contestó (confirmado o descartado): la fila se ve apagada para que sepa que no tiene que volver a mirarla.
export const estaRevisado = (h: Pick<HallazgoVista, 'estado'>): boolean => h.estado === 'confirmado' || h.estado === 'descartado';

// El nombre de la foto donde está el hallazgo (Frente, Trasera…), o null si no se sabe: nunca se inventa.
export function etiquetaDeFoto(fotos: readonly FotoVista[] | null | undefined, fotoId: string): string | null {
  const etiqueta = fotos?.find((f) => f.fotoId === fotoId)?.etiqueta;
  return typeof etiqueta === 'string' && etiqueta.trim() !== '' ? etiqueta.trim() : null;
}

// «número. tipo · foto»: dice QUÉ daño y EN QUÉ foto (así la persona lo encuentra sin adivinar).
export function tituloHallazgo(h: Pick<HallazgoVista, 'etiquetaTipo'>, numero: number, fotoEtiqueta?: string | null): string {
  const foto = typeof fotoEtiqueta === 'string' && fotoEtiqueta.trim() !== '' ? ` · ${fotoEtiqueta.trim()}` : '';
  return `${numero}. ${etiquetaTipoDano(h.etiquetaTipo)}${foto}`;
}

export function ubicacionDeHallazgo(h: Pick<HallazgoVista, 'zona'>): string {
  const lugar = ubicacionAproximada(h.zona);
  return lugar === null ? TEXTO_SIN_ZONA : `Zona aproximada: ${lugar}`;
}

// Lo que anuncia el lector de pantalla: EMPIEZA por el texto visible de la fila («número. tipo») y no repite lo que ya se lee aparte.
export function etiquetaAccesibleHallazgo(h: HallazgoVista, numero: number, fotoEtiqueta?: string | null): string {
  const partes = [tituloHallazgo(h, numero, fotoEtiqueta), ubicacionDeHallazgo(h), textoBanda(h.banda), etiquetaEstadoHallazgo(h.estado, h.origen), h.noCoincide === true ? 'El cliente marcó que no coincide' : null];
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
