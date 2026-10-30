import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  PagoYaCerradoError,
  PagosRepositorio,
  type DatosPagadorRegistrados,
  type DatosRegistrarIntento,
  type EstadoPago,
  type IntentoPago,
  type MetodoPagoPasarela,
  type Pago,
  type ServicioParaPago,
  type ResultadoSincronizacion,
} from '../domain/pago.js';

// Error propio de registrar_intento_pago_hu21: el pago ya estaba pagado o reembolsado.
const SQLSTATE_PAGO_CERRADO = 'ES409';
const COLUMNAS_INTENTO = 'id, pago_id, metodo_pago, id_request, transaccion_id, estado, created_at, payload_respuesta, expira_en, pagos(servicio_id)';

type RelacionUno<T> = T | T[] | null;

function uno<T>(relacion: RelacionUno<T>): T | null {
  return Array.isArray(relacion) ? (relacion[0] ?? null) : relacion;
}

interface FilaPago {
  id: string;
  servicio_id: string;
  monto: number | string;
  estado: string;
  metodo_pago: string | null;
  transaccion_id: string | null;
}

interface FilaIntento {
  id: string;
  pago_id: string;
  metodo_pago: string;
  id_request: string | null;
  transaccion_id: string;
  estado: string;
  created_at: string;
  payload_respuesta?: Record<string, unknown> | null;
  expira_en?: string | null;
  pagos: RelacionUno<{ servicio_id: string }>;
}

interface FilaServicio {
  id: string;
  precio: number | string;
  estado: string;
  estado_pago: string;
  direccion_recogida: string;
  tipos_lavado: RelacionUno<{ nombre: string }>;
  clientes: RelacionUno<{ user_id: string }>;
}

export function filaAPago(fila: FilaPago): Pago {
  return {
    id: fila.id,
    servicioId: fila.servicio_id,
    monto: Number(fila.monto),
    estado: fila.estado as EstadoPago,
    metodoPago: (fila.metodo_pago as MetodoPagoPasarela | null) ?? null,
    transaccionId: fila.transaccion_id,
  };
}

export function filaAIntento(fila: FilaIntento): IntentoPago {
  return {
    id: fila.id,
    pagoId: fila.pago_id,
    servicioId: uno(fila.pagos)?.servicio_id ?? '',
    metodoPago: fila.metodo_pago as MetodoPagoPasarela,
    idRequest: fila.id_request,
    transaccionId: fila.transaccion_id,
    estado: fila.estado as EstadoPago,
    creadoAt: new Date(fila.created_at).toISOString(),
    payloadRespuesta: (fila.payload_respuesta as Record<string, unknown>) ?? null,
    expiraEn: fila.expira_en ?? null,
  };
}

@Injectable()
export class SupabasePagosRepositorio implements PagosRepositorio {
  private readonly logger = new Logger(SupabasePagosRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, key, { auth: { persistSession: false } });
  }

  async buscarServicio(servicioId: string): Promise<ServicioParaPago | null> {
    const { data, error } = await this.admin
      .from('servicios')
      .select('id, precio, estado, estado_pago, direccion_recogida, tipos_lavado(nombre), clientes(user_id)')
      .eq('id', servicioId)
      .maybeSingle();
    if (error) this.fallar('buscar el servicio', error.message);
    if (!data) return null;
    const fila = data as unknown as FilaServicio;
    return {
      id: fila.id,
      clienteUserId: uno(fila.clientes)?.user_id ?? null,
      precio: Number(fila.precio),
      estado: fila.estado,
      estadoPago: fila.estado_pago as EstadoPago,
      direccion: fila.direccion_recogida,
      tipoLavadoNombre: uno(fila.tipos_lavado)?.nombre ?? '',
    };
  }

  async buscarDatosPagador(userId: string): Promise<DatosPagadorRegistrados> {
    const { data, error } = await this.admin
      .from('clientes')
      .select('nombre, apellido, cedula, telefono')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.fallar('buscar los datos del cliente', error.message);
    const { data: usuario } = await this.admin.auth.admin.getUserById(userId);
    return {
      nombre: data?.nombre ?? null,
      apellido: data?.apellido ?? null,
      cedula: data?.cedula ?? null,
      telefono: data?.telefono ?? null,
      email: usuario?.user?.email ?? null,
    };
  }

  async buscarPagoDeServicio(servicioId: string): Promise<Pago | null> {
    const { data, error } = await this.admin
      .from('pagos')
      .select('id, servicio_id, monto, estado, metodo_pago, transaccion_id')
      .eq('servicio_id', servicioId)
      .eq('concepto', 'servicio')
      .maybeSingle();
    if (error) this.fallar('buscar el pago', error.message);
    return data ? filaAPago(data as FilaPago) : null;
  }

  async listarIntentosPendientes(pagoId: string): Promise<IntentoPago[]> {
    const { data, error } = await this.admin
      .from('pagos_intentos')
      .select(COLUMNAS_INTENTO)
      .eq('pago_id', pagoId)
      .eq('estado', 'pendiente')
      .order('created_at', { ascending: false });
    if (error) this.fallar('listar los intentos de pago', error.message);
    return ((data ?? []) as unknown as FilaIntento[]).map(filaAIntento);
  }

  async buscarIntentoPorIdRequest(idRequest: string): Promise<IntentoPago | null> {
    const { data, error } = await this.admin
      .from('pagos_intentos')
      .select(COLUMNAS_INTENTO)
      .eq('id_request', idRequest)
      .maybeSingle();
    if (error) this.fallar('buscar el intento de pago', error.message);
    return data ? filaAIntento(data as unknown as FilaIntento) : null;
  }

  async listarIntentosPendientesGlobal(limite: number): Promise<IntentoPago[]> {
    const { data, error } = await this.admin
      .from('pagos_intentos')
      .select(COLUMNAS_INTENTO)
      .eq('estado', 'pendiente')
      .order('created_at', { ascending: true })
      .limit(limite);
    if (error) this.fallar('listar los intentos pendientes', error.message);
    return ((data ?? []) as unknown as FilaIntento[]).map(filaAIntento);
  }

  async registrarIntento(datos: DatosRegistrarIntento): Promise<string> {
    const { data, error } = await this.admin.rpc('registrar_intento_pago_hu21', {
      p_servicio_id: datos.servicioId,
      p_monto: datos.monto,
      p_metodo: datos.metodoPago,
      p_referencia: datos.referencia,
      p_id_request: datos.idRequest,
      p_idempotency_key: datos.idempotencyKey,
      p_transaccion_id: datos.transaccionId,
      p_payload: datos.payload,
      p_expira_en: datos.expiraEn,
    });
    if (error) {
      if (error.code === SQLSTATE_PAGO_CERRADO) throw new PagoYaCerradoError(error.message);
      this.fallar('registrar el intento de pago', error.message);
    }
    return data as string;
  }

  async sincronizarIntento(
    intentoId: string,
    estado: EstadoPago,
    payload: Record<string, unknown>,
  ): Promise<ResultadoSincronizacion> {
    const { data, error } = await this.admin.rpc('sincronizar_intento_pago_hu21', {
      p_intento_id: intentoId,
      p_estado: estado,
      p_payload: payload,
    });
    if (error) this.fallar('sincronizar el intento de pago', error.message);
    return data as ResultadoSincronizacion;
  }

  // El detalle queda en el log; hacia arriba sale un mensaje sin datos internos.
  private fallar(accion: string, detalle: string): never {
    this.logger.error(`Pagos: no se pudo ${accion}: ${detalle}`);
    throw new Error(`No se pudo ${accion}`);
  }
}
