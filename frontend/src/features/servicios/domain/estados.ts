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
  color: string;
  esPendientePago: boolean;
}

export function etiquetaEstadoServicio(estado: string, estadoPago?: string): InfoEstadoVisual {
  if (estado === 'solicitado' && estadoPago === 'pendiente') {
    return { texto: 'Pendiente de pago', color: '#D97706', esPendientePago: true };
  }
  if (estadoPago === 'fallido') {
    return { texto: 'Pago fallido', color: '#DC2626', esPendientePago: false };
  }
  return { texto: NOMBRES_ESTADO[estado] ?? estado, color: '#059669', esPendientePago: false };
}

