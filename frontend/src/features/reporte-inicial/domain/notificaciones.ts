import type { AvisoDelConductor, PendienteDelCliente } from './tipos';

// HU15 — Notificaciones del reporte para el apartado «Notificaciones» (y la campana). PURO. Salen de lo que el servidor ya calcula:
//  · al CLIENTE, cada reporte que su conductor le envió y que todavía no respondió (desaparece al responder);
//  · al CONDUCTOR, cada respuesta en la que el cliente NO aceptó y que todavía no vio (desaparece al abrir el reporte, que la marca como vista).
export interface NotificacionReporte {
  id: string;
  servicioId: string;
  titulo: string;
  texto: string;
  ruta: string;
}

export function notificacionesCliente(pendientes: readonly PendienteDelCliente[] | null | undefined): NotificacionReporte[] {
  if (!Array.isArray(pendientes)) return [];
  return pendientes.map((p) => ({
    id: `reporte-${p.reporteId}-v${p.version}`,
    servicioId: p.servicioId,
    titulo: 'Tienes un reporte por revisar',
    texto: p.sinRespuesta
      ? 'Tu conductor sigue esperando que revises el reporte del estado inicial de tu vehículo.'
      : 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
    ruta: `/servicios/${encodeURIComponent(p.servicioId)}/reporte`,
  }));
}

export function notificacionesConductor(avisos: readonly AvisoDelConductor[] | null | undefined): NotificacionReporte[] {
  if (!Array.isArray(avisos)) return [];
  return avisos
    .filter((a) => a.estado === 'con_discrepancia')
    .map((a) => ({
      id: `respuesta-${a.reporteId}-v${a.version}`,
      servicioId: a.servicioId,
      titulo: 'El cliente no aceptó el reporte',
      texto: a.escalado
        ? 'El cliente no estuvo de acuerdo otra vez y el reporte pasó a administración. Revisa lo que marcó.'
        : 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
      ruta: `/reporte-inicial/${encodeURIComponent(a.servicioId)}`,
    }));
}
