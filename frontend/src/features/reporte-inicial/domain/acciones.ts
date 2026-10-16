import { etiquetaEstado, textoModoManual, textoRespuestaDelCliente } from './textos';
import type { VistaReporte } from './tipos';

// HU15 · T32 · RH15-47, RH15-63, RH15-65 — Qué muestra y qué permite la pantalla del conductor según el estado del reporte, y por qué el botón
// «Llevar al lavadero» puede estar deshabilitado. PURO: solo decide la INTERFAZ; el servidor sigue siendo la autoridad (un estado desconocido o un
// dato raro falla CERRADO: solo lectura, sin enviar ni auditar).

export type FaseConductor = 'generando' | 'auditoria' | 'esperando_cliente' | 'sin_respuesta' | 'discrepancia' | 'aceptado' | 'reemplazado' | 'desconocida';

export interface AccionesConductor {
  fase: FaseConductor;
  // Confirmar o descartar hallazgos.
  puedeAuditar: boolean;
  // «Agregar hallazgo».
  agregar: boolean;
  // «Enviar al cliente»: visible solo en borrador; deshabilitado con el motivo mientras haya hallazgos sin revisar.
  enviar: { visible: boolean; habilitado: boolean; motivo: string | null };
  // «Ajustar»: crea la versión nueva desde una discrepancia.
  ajustar: { visible: boolean };
  // Línea principal de estado para la persona.
  mensaje: string | null;
  // Lo que dijo el cliente en la ronda anterior (al ajustar la versión nueva).
  comentarioAnterior: string | null;
}

export const MENSAJE_GENERANDO = 'Generando reporte… Esto puede tardar un momento.';
export const MENSAJE_ESPERANDO_CLIENTE = 'Enviado al cliente. Esperando su respuesta.';
export const MENSAJE_SIN_RESPUESTA = 'El cliente no ha respondido en más de 24 horas. Contáctalo o pide ayuda a administración.';
export const MENSAJE_ESCALADO = 'Administración ya está al tanto de este reporte.';
export const MENSAJE_ANALISIS_PARCIAL = 'El análisis automático quedó incompleto: revisa también las fotos sin hallazgos.';
export const MENSAJE_VERSION_ANTERIOR = 'Esta es una versión anterior del reporte.';

const NADA = { visible: false, habilitado: false, motivo: null } as const;

const pendientesDe = (v: VistaReporte): number => {
  const n = v.resumen?.propuestos;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0;
};

const comentarioAnteriorDe = (v: VistaReporte): string | null => {
  const c = v.respuestaAnterior?.comentario;
  return typeof c === 'string' && c.trim() !== '' ? c : null;
};

const SOLO_LECTURA = (fase: FaseConductor, mensaje: string | null, v: VistaReporte): AccionesConductor => ({
  fase,
  puedeAuditar: false,
  agregar: false,
  enviar: { ...NADA },
  ajustar: { visible: false },
  mensaje,
  comentarioAnterior: comentarioAnteriorDe(v),
});

export function accionesConductor(v: VistaReporte): AccionesConductor {
  switch (v.estado) {
    case 'generando':
      return SOLO_LECTURA('generando', MENSAJE_GENERANDO, v);

    case 'borrador_ia':
    case 'borrador_manual': {
      const pendientes = pendientesDe(v);
      const motivo = pendientes === 0 ? null : pendientes === 1 ? 'Revisa el hallazgo pendiente antes de enviar.' : `Revisa los ${pendientes} hallazgos pendientes antes de enviar.`;
      const avisos = [textoModoManual(v.motivoManual), v.analisisParcial === true ? MENSAJE_ANALISIS_PARCIAL : null].filter((t): t is string => t !== null);
      return {
        fase: 'auditoria',
        puedeAuditar: true,
        agregar: true,
        enviar: { visible: true, habilitado: pendientes === 0, motivo },
        ajustar: { visible: false },
        mensaje: avisos.length > 0 ? avisos.join(' ') : null,
        comentarioAnterior: comentarioAnteriorDe(v),
      };
    }

    case 'enviado_cliente':
      return v.sinRespuesta === true ? SOLO_LECTURA('sin_respuesta', MENSAJE_SIN_RESPUESTA, v) : SOLO_LECTURA('esperando_cliente', MENSAJE_ESPERANDO_CLIENTE, v);

    case 'con_discrepancia': {
      const dicho = textoRespuestaDelCliente(v.respuesta) ?? 'El cliente no estuvo de acuerdo con el reporte.';
      return { ...SOLO_LECTURA('discrepancia', v.escalado === true ? `${dicho} ${MENSAJE_ESCALADO}` : dicho, v), ajustar: { visible: true } };
    }

    case 'aceptado':
      return SOLO_LECTURA('aceptado', textoRespuestaDelCliente(v.respuesta) ?? 'El cliente aceptó el reporte.', v);

    case 'reemplazado':
      return SOLO_LECTURA('reemplazado', MENSAJE_VERSION_ANTERIOR, v);

    default:
      return SOLO_LECTURA('desconocida', null, v);
  }
}

// Consulta periódica al servidor (RH15-04): solo mientras el reporte se genera. Cada 3 s; las horas siempre las da el servidor.
export const INTERVALO_CONSULTA_GENERANDO_MS = 3000;
export const intervaloDeConsultaMs = (estado: unknown): number | null => (estado === 'generando' ? INTERVALO_CONSULTA_GENERANDO_MS : null);

export interface PasoAlLavadero {
  habilitado: boolean;
  motivo: string | null;
}

export const MOTIVO_SIN_REPORTE = 'Falta elaborar el reporte de estado inicial';
export const MOTIVO_GENERANDO = 'Generando reporte…';
export const MOTIVO_SIN_ENVIAR = 'Falta enviar el reporte al cliente';
export const MOTIVO_SIN_ACEPTAR = 'Falta que el cliente acepte el reporte';
export const MOTIVO_SIN_ACUERDO = 'El cliente no aceptó: revísalo con él';

// El botón «Llevar al lavadero» (RH15-47): visible siempre y habilitado SOLO con el reporte aceptado. `null` = todavía no hay reporte. Un estado
// raro o que no se conoce deja el botón deshabilitado (falla cerrado). El servidor además lo impone (backend y base).
export function motivoLlevarAlLavadero(estado: string | null | undefined): PasoAlLavadero {
  if (estado === 'aceptado') return { habilitado: true, motivo: null };
  if (estado === null) return { habilitado: false, motivo: MOTIVO_SIN_REPORTE };
  switch (estado) {
    case 'generando':
      return { habilitado: false, motivo: MOTIVO_GENERANDO };
    case 'borrador_ia':
    case 'borrador_manual':
      return { habilitado: false, motivo: MOTIVO_SIN_ENVIAR };
    case 'con_discrepancia':
      return { habilitado: false, motivo: MOTIVO_SIN_ACUERDO };
    default:
      return { habilitado: false, motivo: MOTIVO_SIN_ACEPTAR };
  }
}

// Lo que la tarjeta del servicio sabe del reporte: su estado (`null` = todavía no hay reporte) y si el cliente tardó más de 24 h (lo calcula el servidor).
export interface ReporteParaTarjeta {
  estado: string | null;
  sinRespuesta?: boolean;
}

export interface AccionReporteTarjeta {
  texto: string;
  ayuda: string;
}

// El botón del reporte en la tarjeta del servicio (con la inspección cerrada) y su línea de ayuda. Siempre lleva al mismo lugar: la pantalla del reporte.
export function accionReporteTarjeta(reporte: ReporteParaTarjeta): AccionReporteTarjeta {
  const { estado } = reporte;
  const ayuda = estado === null ? MOTIVO_SIN_REPORTE : etiquetaEstado(estado, { sinRespuesta: reporte.sinRespuesta === true });
  switch (estado) {
    case null:
      return { texto: 'Elaborar reporte de estado inicial', ayuda };
    case 'borrador_ia':
    case 'borrador_manual':
      return { texto: 'Revisar y enviar el reporte', ayuda };
    case 'enviado_cliente':
      return { texto: 'Ver reporte enviado', ayuda };
    case 'con_discrepancia':
      return { texto: 'Revisar respuesta del cliente', ayuda };
    case 'aceptado':
      return { texto: 'Ver reporte aceptado', ayuda };
    default:
      return { texto: 'Ver reporte de estado inicial', ayuda };
  }
}
