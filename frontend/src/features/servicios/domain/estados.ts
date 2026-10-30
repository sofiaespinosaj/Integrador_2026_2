// Nombres en español de los 12 estados del servicio (enum `estado_servicio` de la base). Un estado que la
// app no conozca se muestra tal cual, sin inventar texto.
export const NOMBRES_ESTADO: Record<string, string> = {
  solicitado: 'Solicitado',
  conductor_asignado: 'Conductor asignado',
  en_camino_recogida: 'En camino a recoger tu vehículo',
  inspeccion_inicial: 'Inspección inicial',
  en_camino_lavadero: 'En camino al lavadero',
  en_lavadero: 'En el lavadero',
  lavado_en_proceso: 'Lavado en proceso',
  lavado_terminado: 'Lavado terminado',
  en_camino_regreso: 'En camino de regreso',
  vehiculo_entregado: 'Vehículo entregado',
  servicio_finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

export function nombreEstado(estado: string): string {
  return NOMBRES_ESTADO[estado] ?? estado;
}

// Los mismos dos estados que el backend deja fuera de «activos» (reglas-solicitud.ts): el resto está activo.
const ESTADOS_NO_ACTIVOS = ['servicio_finalizado', 'cancelado'];

export function esEstadoActivo(estado: string): boolean {
  return !ESTADOS_NO_ACTIVOS.includes(estado);
}

export interface InfoEstadoVisual {
  texto: string;
  esPendientePago: boolean;
}

// HU21: mientras espera conductor («solicitado»), el estado que ve el cliente depende del pago: «Pendiente de pago»
// (no se asigna conductor), «Pago no aprobado» o, ya pagado, «Servicio confirmado · Buscando conductor». Desde que hay
// conductor manda el estado del servicio.
export const TEXTO_PENDIENTE_PAGO = 'Pendiente de pago';
export const TEXTO_PAGO_FALLIDO = 'Pago no aprobado';
export const TEXTO_CONFIRMADO = 'Servicio confirmado · Buscando conductor';

export function etiquetaEstadoServicio(estado: string, estadoPago?: string): InfoEstadoVisual {
  if (estado === 'solicitado') {
    if (estadoPago === 'pendiente') return { texto: TEXTO_PENDIENTE_PAGO, esPendientePago: true };
    if (estadoPago === 'fallido') return { texto: TEXTO_PAGO_FALLIDO, esPendientePago: true };
    if (estadoPago === 'pagado') return { texto: TEXTO_CONFIRMADO, esPendientePago: false };
  }
  return { texto: nombreEstado(estado), esPendientePago: false };
}

