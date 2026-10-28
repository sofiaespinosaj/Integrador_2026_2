export type EstadoPago = 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';
export type MetodoPagoPasarela = 'pse' | 'breb';

export interface Pago {
  id: string;
  servicioId: string;
  concepto: string;
  monto: number;
  estado: EstadoPago;
  pasarela: string;
  metodoPago: MetodoPagoPasarela;
  referenciaPasarela: string | null;
  transaccionId: string | null;
  payloadRespuesta: unknown | null;
  createdAt: string;
  updatedAt: string;
}

export interface DatosCrearPago {
  servicioId: string;
  concepto?: string;
  monto: number;
  pasarela?: string;
  metodoPago: MetodoPagoPasarela;
  referenciaPasarela?: string;
  transaccionId?: string;
  payloadRespuesta?: unknown;
}

export abstract class PagosRepositorio {
  abstract crear(datos: DatosCrearPago): Promise<Pago>;
  abstract buscarPorServicioId(servicioId: string): Promise<Pago | null>;
  abstract buscarPorTransaccionId(transaccionId: string): Promise<Pago | null>;
  abstract actualizarEstado(
    id: string,
    estado: EstadoPago,
    transaccionId?: string,
    payload?: unknown,
  ): Promise<void>;
  abstract actualizarEstadoServicioYPago(
    servicioId: string,
    estado: EstadoPago,
    transaccionId?: string,
    payload?: unknown,
  ): Promise<void>;
}
