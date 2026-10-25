// HU19 · T52 · RH19-44 — Los textos de las notificaciones del reporte comparativo. PUROS y FIJOS: sin nombres, placas, porcentajes ni nada del cliente; solo dicen
// qué pasó y a qué pantalla de la app llevan. Se guardan en la tabla «notificaciones» de HU15 (la migración D de HU19 amplía su CHECK con estos cuatro tipos) y
// salen por la misma bandeja y la misma campana. El administrador no tiene bandeja: ve la cola de desacuerdos por consulta (design §7).
export const TIPOS_NOTIFICACION_COMPARATIVO = ['comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto'] as const;
export type TipoNotificacionComparativo = (typeof TIPOS_NOTIFICACION_COMPARATIVO)[number];

export interface ContenidoNotificacionComparativo {
  tipo: TipoNotificacionComparativo;
  titulo: string;
  texto: string;
  ruta: string;
}

// El id va codificado: la ruta debe cumplir `^/[A-Za-z0-9/_%-]+$` (CHECK de la tabla).
const rutaCliente = (servicioId: string) => `/servicios/${encodeURIComponent(servicioId)}/reporte-final`;
const rutaConductor = (servicioId: string) => `/reporte-comparativo/${encodeURIComponent(servicioId)}`;

// Al CLIENTE, cuando el conductor confirma el reporte comparativo.
export function notificacionComparativoConfirmado(servicioId: string): ContenidoNotificacionComparativo {
  return {
    tipo: 'comparativo_confirmado',
    titulo: 'Tu reporte comparativo está listo',
    texto: 'Tu conductor revisó el estado de tu vehículo antes y después del servicio. Revísalo y valídalo, o cuéntanos si no estás de acuerdo.',
    ruta: rutaCliente(servicioId),
  };
}

// Al CONDUCTOR, cuando el cliente valida el reporte (con o sin observaciones): ya puede entregar el vehículo.
export function notificacionComparativoValidado(servicioId: string, conObservaciones: boolean): ContenidoNotificacionComparativo {
  return {
    tipo: 'comparativo_validado',
    titulo: 'El cliente validó el reporte',
    texto: conObservaciones
      ? 'El cliente validó el reporte comparativo y dejó algunas observaciones. Revísalas; ya puedes entregar el vehículo.'
      : 'El cliente validó el reporte comparativo. Ya puedes entregar el vehículo.',
    ruta: rutaConductor(servicioId),
  };
}

// Al CONDUCTOR, cuando el cliente no está de acuerdo: el reporte pasa a administración y la entrega queda en espera.
export function notificacionComparativoDesacuerdo(servicioId: string): ContenidoNotificacionComparativo {
  return {
    tipo: 'comparativo_desacuerdo',
    titulo: 'El cliente no está de acuerdo con el reporte',
    texto: 'El reporte pasó a administración. La entrega del vehículo queda en espera hasta que se resuelva.',
    ruta: rutaConductor(servicioId),
  };
}

// Al CLIENTE, cuando administración resuelve su desacuerdo.
export function notificacionComparativoResueltoParaCliente(servicioId: string): ContenidoNotificacionComparativo {
  return {
    tipo: 'comparativo_resuelto',
    titulo: 'Administración resolvió tu desacuerdo',
    texto: 'Administración revisó el reporte comparativo de tu vehículo y registró su decisión. Puedes consultarla en la pantalla del reporte.',
    ruta: rutaCliente(servicioId),
  };
}

// Al CONDUCTOR, cuando administración resuelve el desacuerdo: ya puede entregar el vehículo.
export function notificacionComparativoResueltoParaConductor(servicioId: string): ContenidoNotificacionComparativo {
  return {
    tipo: 'comparativo_resuelto',
    titulo: 'Administración resolvió el desacuerdo',
    texto: 'Administración resolvió el desacuerdo del cliente con el reporte comparativo. Ya puedes entregar el vehículo.',
    ruta: rutaConductor(servicioId),
  };
}
