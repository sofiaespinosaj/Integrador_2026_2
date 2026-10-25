import type { DiferenciaCliente, EntradaRespuestaCliente, VistaComparativoCliente } from './tipos';

// HU19 · T57 · RH19-41 a RH19-47, CA 26 a 29 — La respuesta del CLIENTE al reporte comparativo: validar (con o sin observaciones) o «No estoy de acuerdo», que EXIGE un comentario.
// PURO y en español: la pantalla solo lo pinta y lo que se manda al servidor sale solo de aquí. Los topes son los del servidor (500 el comentario general, 280 el de una
// diferencia). El silencio nunca valida: pasadas 24 h el reporte sigue «pendiente» y solo cambia el texto (lo calcula el servidor).

export const LIMITE_COMENTARIO_RESPUESTA = 500;
export const LIMITE_COMENTARIO_MARCA = 280;

export type DecisionCliente = 'validar' | 'desacuerdo';

// Lo que la persona va armando antes de responder. `marcas` va por id de diferencia.
export interface MarcaDiferencia {
  marcada: boolean;
  comentario: string;
}

export interface BorradorComparativo {
  comentario: string;
  marcas: Record<string, MarcaDiferencia>;
}

const MENSAJE_SIN_COMENTARIO = 'Para no estar de acuerdo, escribe un comentario.';

export function validarRespuesta(decision: DecisionCliente, b: BorradorComparativo): { valido: boolean; error: string | null } {
  const comentario = b.comentario.trim();
  if (comentario.length > LIMITE_COMENTARIO_RESPUESTA) return { valido: false, error: `El comentario puede tener hasta ${LIMITE_COMENTARIO_RESPUESTA} caracteres.` };
  if (Object.values(b.marcas).some((m) => m.comentario.trim().length > LIMITE_COMENTARIO_MARCA)) {
    return { valido: false, error: `El comentario de una diferencia puede tener hasta ${LIMITE_COMENTARIO_MARCA} caracteres.` };
  }
  if (decision === 'desacuerdo' && comentario === '') return { valido: false, error: MENSAJE_SIN_COMENTARIO };
  return { valido: true, error: null };
}

// Lo que se manda: solo la decisión, el comentario recortado si lo hay, y las diferencias señaladas o comentadas. Se llama con una respuesta ya validada.
export function construirEntradaRespuesta(decision: DecisionCliente, b: BorradorComparativo): EntradaRespuestaCliente {
  const comentario = b.comentario.trim();
  const marcas = Object.entries(b.marcas)
    .filter(([, m]) => m.marcada || m.comentario.trim() !== '')
    .map(([diferenciaId, m]) => ({ diferenciaId, ...(m.comentario.trim() !== '' ? { comentario: m.comentario.trim() } : {}) }));
  return { decision, ...(comentario !== '' ? { comentario } : {}), ...(marcas.length > 0 ? { marcas } : {}) };
}

// «Validar» pasa a «Validar con observaciones» cuando hay un comentario o una diferencia señalada.
export const hayObservaciones = (b: BorradorComparativo): boolean => b.comentario.trim() !== '' || Object.values(b.marcas).some((m) => m.marcada || m.comentario.trim() !== '');

export type FaseCliente = 'pendiente' | 'sin_respuesta' | 'validado' | 'con_desacuerdo' | 'resuelto' | 'desconocida';

export interface AccionesCliente {
  fase: FaseCliente;
  puedeResponder: boolean;
}

// Qué puede hacer el cliente según el estado. Un estado desconocido (o uno que el cliente no debería ver) falla CERRADO: solo lectura.
export function accionesCliente(v: VistaComparativoCliente): AccionesCliente {
  switch (v.estado) {
    case 'confirmado_conductor':
      return { fase: v.sinRespuesta ? 'sin_respuesta' : 'pendiente', puedeResponder: true };
    case 'validado_cliente':
      return { fase: 'validado', puedeResponder: false };
    case 'con_desacuerdo':
      return { fase: 'con_desacuerdo', puedeResponder: false };
    case 'resuelto_admin':
      return { fase: 'resuelto', puedeResponder: false };
    default:
      return { fase: 'desconocida', puedeResponder: false };
  }
}

// Textos del texto legal propuesto (T14, [REVISIÓN LEGAL]): se muestran arriba del reporte según el modo en que se hizo.
export const AVISO_CLIENTE_IA =
  'Revisado por tu conductor. Una herramienta automática ayudó a comparar las fotos del vehículo antes y después del servicio. Tu conductor revisó y confirmó el resultado. Puedes validarlo o decir que no estás de acuerdo.';
export const AVISO_CLIENTE_MANUAL =
  'Revisado por tu conductor, sin análisis automático. Tu conductor comparó las fotos del vehículo antes y después del servicio. Puedes validarlo o decir que no estás de acuerdo.';

export const textoDeLaVista = (v: Pick<VistaComparativoCliente, 'modo'>): string => (v.modo === 'ia' ? AVISO_CLIENTE_IA : AVISO_CLIENTE_MANUAL);

// El aviso del detalle del servicio: sale en TODOS los estados que el cliente ve, para que siempre pueda volver a abrir el reporte (antes de responder, para revisarlo; después,
// para consultarlo). Nulo sin reporte, en generación o en borrador: para él todavía no existe.
export function textoBannerCliente(estado: unknown): string | null {
  switch (estado) {
    case 'confirmado_conductor':
      return 'Tienes el reporte comparativo de tu vehículo por revisar.';
    case 'validado_cliente':
      return 'Validaste el reporte comparativo de tu vehículo.';
    case 'con_desacuerdo':
      return 'Tu desacuerdo con el reporte comparativo está en revisión.';
    case 'resuelto_admin':
      return 'Administración resolvió tu desacuerdo con el reporte comparativo.';
    default:
      return null;
  }
}

export const TEXTO_SIN_RESPUESTA =
  'Aún no respondes este reporte. Mientras no lo valides o registres tu desacuerdo, el conductor no puede entregarte el vehículo.';

// La línea de estado que lee el cliente. Nula en un estado que el cliente no ve.
export function textoEstadoCliente(v: VistaComparativoCliente): string | null {
  switch (v.estado) {
    case 'confirmado_conductor':
      return v.sinRespuesta ? TEXTO_SIN_RESPUESTA : 'Revisa el reporte y valídalo, o cuéntanos si no estás de acuerdo.';
    case 'validado_cliente':
      return v.conObservaciones === true ? 'Validaste este reporte con observaciones. Tu conductor ya puede entregarte el vehículo.' : 'Validaste este reporte. Tu conductor ya puede entregarte el vehículo.';
    case 'con_desacuerdo':
      return 'Registraste tu desacuerdo. Un administrador revisará tu caso. Mientras tanto, la entrega del vehículo queda en espera.';
    case 'resuelto_admin':
      return v.motivoResolucion ? `Administración resolvió tu desacuerdo. Su decisión: ${v.motivoResolucion}` : 'Administración resolvió tu desacuerdo.';
    default:
      return null;
  }
}

export const tituloDiferenciaCliente = (d: DiferenciaCliente, numero: number): string => `Diferencia ${numero}: ${d.tipoEtiqueta ?? 'Otro daño'}`;

// Texto del lector de pantalla: EMPIEZA por el título visible y suma ángulo y categoría.
export const etiquetaAccesibleDiferenciaCliente = (d: DiferenciaCliente, numero: number, anguloEtiqueta: string): string =>
  [tituloDiferenciaCliente(d, numero), `en ${anguloEtiqueta}`, d.categoriaEtiqueta].filter((t): t is string => typeof t === 'string' && t !== '').join('. ');
