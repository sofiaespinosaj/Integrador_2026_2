// Los mismos 4 estados de los CHECK de servicios.estado_pago, pagos.estado y pagos_intentos.estado.
export const CODIGOS_ESTADO_PAGO = ['pendiente', 'pagado', 'fallido', 'reembolsado'] as const;
export type EstadoPago = (typeof CODIGOS_ESTADO_PAGO)[number];
export type ResultadoSincronizacion = EstadoPago | 'alerta_doble_cobro';
export type MetodoPagoPasarela = 'pse' | 'breb';

// Pago de concepto «servicio» (uno por servicio). transaccionId es el del último intento o, si se pagó, el aprobado.
export interface Pago {
  id: string;
  servicioId: string;
  monto: number;
  estado: EstadoPago;
  metodoPago: MetodoPagoPasarela | null;
  transaccionId: string | null;
}

// Cada transacción creada en Megapagos (tabla pagos_intentos). Ninguna se sobrescribe.
export interface IntentoPago {
  id: string;
  pagoId: string;
  servicioId: string;
  metodoPago: MetodoPagoPasarela;
  idRequest: string | null;
  transaccionId: string;
  estado: EstadoPago;
  creadoAt: string;
  payloadRespuesta?: Record<string, unknown> | null;
  expiraEn?: string | null;
}

export interface ServicioParaPago {
  id: string;
  clienteUserId: string | null;
  precio: number;
  estado: string;
  estadoPago: EstadoPago;
  direccion: string;
  tipoLavadoNombre: string;
}

// Lo que el cliente tiene registrado; cualquier campo puede faltar.
export interface DatosPagadorRegistrados {
  nombre: string | null;
  apellido: string | null;
  cedula: string | null;
  telefono: string | null;
  email: string | null;
}

export interface DatosRegistrarIntento {
  servicioId: string;
  monto: number;
  metodoPago: MetodoPagoPasarela;
  referencia: string;
  idRequest: string | null;
  idempotencyKey: string;
  transaccionId: string;
  payload: Record<string, unknown>;
  expiraEn: string | null;
}

// El pago ya estaba pagado o reembolsado cuando se quiso registrar un intento nuevo.
export class PagoYaCerradoError extends Error {}

export abstract class PagosRepositorio {
  abstract buscarServicio(servicioId: string): Promise<ServicioParaPago | null>;
  abstract buscarDatosPagador(userId: string): Promise<DatosPagadorRegistrados>;
  abstract buscarPagoDeServicio(servicioId: string): Promise<Pago | null>;
  abstract listarIntentosPendientes(pagoId: string): Promise<IntentoPago[]>;
  abstract buscarIntentoPorIdRequest(idRequest: string): Promise<IntentoPago | null>;
  // Los pendientes más antiguos primero (conciliación).
  abstract listarIntentosPendientesGlobal(limite: number): Promise<IntentoPago[]>;
  abstract registrarIntento(datos: DatosRegistrarIntento): Promise<string>;
  abstract sincronizarIntento(
    intentoId: string,
    estado: EstadoPago,
    payload: Record<string, unknown>,
  ): Promise<ResultadoSincronizacion>;
}

// El admin ve y paga cualquier servicio; el cliente, solo los suyos (sin dueño conocido: nadie más que el admin).
export function puedeOperarServicio(servicio: ServicioParaPago, userId: string, rol?: string): boolean {
  if (rol === 'admin') return true;
  return servicio.clienteUserId !== null && servicio.clienteUserId === userId;
}
