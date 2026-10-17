import type { EntradaHallazgo, EntradaRespuesta } from './tipos';

// HU15 · T38 · RH15-28…32 — La respuesta del CLIENTE al reporte: aceptar (con o sin correcciones) o «No estoy de acuerdo», que EXIGE detalle (un comentario, una marca
// «no coincide», un comentario sobre un hallazgo o algo agregado). PURO, en español: la pantalla solo lo pinta y lo que se manda al servidor sale solo de aquí.
// Los topes son los del servidor (500 el comentario general, 280 el de un hallazgo, 20 agregados).

export const LIMITE_COMENTARIO_GENERAL = 500;
export const LIMITE_COMENTARIO_HALLAZGO = 280;
export const MAXIMO_AGREGADOS = 20;

export interface MarcaBorrador {
  noCoincide: boolean;
  comentario: string;
}

// Lo que la persona va armando en la pantalla antes de responder. `marcas` va por id de hallazgo.
export interface BorradorRespuesta {
  comentario: string;
  marcas: Record<string, MarcaBorrador>;
  agregados: EntradaHallazgo[];
}

const MENSAJE_SIN_DETALLE = 'Para no aceptar el reporte, indica qué no coincide o escribe un comentario.';

const marcaCuenta = (m: MarcaBorrador) => m.noCoincide || m.comentario.trim() !== '';

export function validarRespuestaCliente(aceptar: boolean, b: BorradorRespuesta): { valido: boolean; error: string | null } {
  if (b.comentario.trim().length > LIMITE_COMENTARIO_GENERAL) return { valido: false, error: `El comentario puede tener hasta ${LIMITE_COMENTARIO_GENERAL} caracteres.` };
  if (Object.values(b.marcas).some((m) => m.comentario.trim().length > LIMITE_COMENTARIO_HALLAZGO)) {
    return { valido: false, error: `El comentario de un hallazgo puede tener hasta ${LIMITE_COMENTARIO_HALLAZGO} caracteres.` };
  }
  if (b.agregados.length > MAXIMO_AGREGADOS) return { valido: false, error: `Puedes agregar hasta ${MAXIMO_AGREGADOS} hallazgos.` };
  if (!aceptar && b.comentario.trim() === '' && !Object.values(b.marcas).some(marcaCuenta) && b.agregados.length === 0) return { valido: false, error: MENSAJE_SIN_DETALLE };
  return { valido: true, error: null };
}

// Lo que se manda al servidor; sin claves vacías. Con un borrador inválido lanza: nunca se manda a medias.
export function construirEntradaRespuesta(aceptar: boolean, b: BorradorRespuesta): EntradaRespuesta {
  const { valido, error } = validarRespuestaCliente(aceptar, b);
  if (!valido) throw new Error(error ?? 'Respuesta inválida');
  const comentario = b.comentario.trim();
  const marcas = Object.entries(b.marcas)
    .filter(([, m]) => marcaCuenta(m))
    .map(([hallazgoId, m]) => ({ hallazgoId, noCoincide: m.noCoincide, ...(m.comentario.trim() !== '' ? { comentario: m.comentario.trim() } : {}) }));
  const agregados = b.agregados.map((a) => ({ ...a, ...(a.comentario?.trim() ? { comentario: a.comentario.trim() } : {}) }));
  for (const a of agregados) if (a.comentario === undefined || a.comentario === '') delete a.comentario;
  return {
    aceptar,
    ...(comentario !== '' ? { comentario } : {}),
    ...(marcas.length > 0 ? { marcas } : {}),
    ...(agregados.length > 0 ? { agregados } : {}),
  };
}

// Pasos cortos al inicio de la pantalla del cliente.
export const PASOS_REVISION_CLIENTE = [
  'Mira cada foto. Tócala para verla en grande.',
  'Debajo de cada foto están los daños que anotó tu conductor. Si alguno no coincide con tu vehículo, márcalo.',
  'Al final, acepta el reporte o dinos que no estás de acuerdo.',
] as const;

// Resumen en palabras de lo que anotó el conductor: cuántos daños y en cuántas fotos.
export function resumenParaCliente(hallazgos: readonly { fotoId: string }[] | null | undefined): string {
  const lista = Array.isArray(hallazgos) ? hallazgos : [];
  if (lista.length === 0) return 'Tu conductor no anotó daños en tu vehículo.';
  const fotos = new Set(lista.map((h) => h.fotoId)).size;
  return `Tu conductor anotó ${lista.length} ${lista.length === 1 ? 'daño' : 'daños'} en ${fotos} ${fotos === 1 ? 'foto' : 'fotos'}.`;
}

export const TEXTO_ACEPTADO_POR_CLIENTE = 'Aceptaste el reporte. Tu conductor ya puede llevar el vehículo al lavadero.';

// Lo que lee el CLIENTE del estado del reporte. El cliente no ve borradores, así que los demás estados no tienen texto.
export function textoEstadoParaCliente(estado: unknown, sinRespuesta: boolean): string | null {
  switch (estado) {
    case 'enviado_cliente':
      return sinRespuesta ? 'Te enviamos el reporte hace más de 24 horas y sigue esperando tu respuesta.' : 'Revisa el reporte y responde: acéptalo o dinos qué no coincide.';
    case 'aceptado':
      return TEXTO_ACEPTADO_POR_CLIENTE;
    case 'con_discrepancia':
      return 'Dijiste que no estabas de acuerdo. El conductor revisará lo que marcaste y te enviará una versión nueva.';
    default:
      return null;
  }
}
