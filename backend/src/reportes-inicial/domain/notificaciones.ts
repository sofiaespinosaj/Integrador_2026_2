// HU15 · D13 · RH15-81 — Los textos de las notificaciones del reporte. PUROS y FIJOS: sin nombres, placas ni nada del cliente; solo dicen qué pasó y a qué
// pantalla de la app llevan.
export type TipoNotificacion = 'reporte_enviado' | 'reporte_no_aceptado' | 'reporte_aceptado';

export interface ContenidoNotificacion {
  tipo: TipoNotificacion;
  titulo: string;
  texto: string;
  ruta: string;
}

// Al CLIENTE, cuando su conductor le envía el reporte.
export function notificacionReporteEnviado(servicioId: string): ContenidoNotificacion {
  return {
    tipo: 'reporte_enviado',
    titulo: 'Tienes un reporte por revisar',
    texto: 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
    ruta: `/servicios/${encodeURIComponent(servicioId)}/reporte`,
  };
}

// Al CONDUCTOR, cuando el cliente no acepta el reporte (al tercer rechazo, además, el reporte pasa a administración).
export function notificacionNoAceptado(servicioId: string, escalado: boolean): ContenidoNotificacion {
  return {
    tipo: 'reporte_no_aceptado',
    titulo: 'El cliente no aceptó el reporte',
    texto: escalado
      ? 'El cliente no estuvo de acuerdo otra vez y el reporte pasó a administración. Revisa lo que marcó.'
      : 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
    ruta: `/reporte-inicial/${encodeURIComponent(servicioId)}`,
  };
}

// Al CONDUCTOR, cuando el cliente acepta el reporte (migración F): ya puede llevar el vehículo al lavadero.
export function notificacionAceptado(servicioId: string, conCorrecciones: boolean): ContenidoNotificacion {
  return {
    tipo: 'reporte_aceptado',
    titulo: 'El cliente aceptó el reporte',
    texto: conCorrecciones
      ? 'El cliente aceptó el reporte con algunas correcciones. Revísalas; ya puedes llevar el vehículo al lavadero.'
      : 'El cliente aceptó el reporte del estado inicial. Ya puedes llevar el vehículo al lavadero.',
    ruta: `/reporte-inicial/${encodeURIComponent(servicioId)}`,
  };
}
