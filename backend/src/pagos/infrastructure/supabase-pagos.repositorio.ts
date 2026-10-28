import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DatosCrearPago, EstadoPago, Pago, PagosRepositorio } from '../domain/pago.js';

interface FilaPago {
  id: string;
  servicio_id: string;
  concepto: string;
  monto: number | string;
  estado: string;
  pasarela: string;
  metodo_pago: string | null;
  referencia_pasarela: string | null;
  transaccion_id: string | null;
  payload_respuesta: unknown | null;
  created_at: string;
  updated_at: string;
}

function filaAPago(fila: FilaPago): Pago {
  return {
    id: fila.id,
    servicioId: fila.servicio_id,
    concepto: fila.concepto,
    monto: Number(fila.monto),
    estado: fila.estado as EstadoPago,
    pasarela: fila.pasarela,
    metodoPago: (fila.metodo_pago as 'pse' | 'breb') || 'pse',
    referenciaPasarela: fila.referencia_pasarela,
    transaccionId: fila.transaccion_id,
    payloadRespuesta: fila.payload_respuesta,
    createdAt: new Date(fila.created_at).toISOString(),
    updatedAt: new Date(fila.updated_at).toISOString(),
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

  async crear(datos: DatosCrearPago): Promise<Pago> {
    const fila = {
      servicio_id: datos.servicioId,
      concepto: datos.concepto ?? 'servicio',
      monto: datos.monto,
      estado: 'pendiente',
      pasarela: datos.pasarela ?? 'megapagos',
      metodo_pago: datos.metodoPago,
      referencia_pasarela: datos.referenciaPasarela ?? null,
      transaccion_id: datos.transaccionId ?? null,
      payload_respuesta: datos.payloadRespuesta ?? null,
    };

    const { data, error } = await this.admin
      .from('pagos')
      .insert(fila)
      .select('*')
      .single();

    if (error) {
      this.logger.error(`Error al insertar pago para servicio ${datos.servicioId}: ${error.message}`);
      throw new Error(`Error en base de datos al registrar pago: ${error.message}`);
    }

    return filaAPago(data as unknown as FilaPago);
  }

  async buscarPorServicioId(servicioId: string): Promise<Pago | null> {
    const { data, error } = await this.admin
      .from('pagos')
      .select('*')
      .eq('servicio_id', servicioId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error al buscar pago de servicio ${servicioId}: ${error.message}`);
      throw new Error(`Error al buscar pago: ${error.message}`);
    }

    return data ? filaAPago(data as unknown as FilaPago) : null;
  }

  async buscarPorTransaccionId(transaccionId: string): Promise<Pago | null> {
    const { data, error } = await this.admin
      .from('pagos')
      .select('*')
      .eq('transaccion_id', transaccionId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error al buscar pago por transaccionId ${transaccionId}: ${error.message}`);
      throw new Error(`Error al buscar pago: ${error.message}`);
    }

    return data ? filaAPago(data as unknown as FilaPago) : null;
  }

  async actualizarEstado(
    id: string,
    estado: EstadoPago,
    transaccionId?: string,
    payload?: unknown,
  ): Promise<void> {
    const updates: Record<string, unknown> = {
      estado,
      updated_at: new Date().toISOString(),
    };
    if (transaccionId) updates.transaccion_id = transaccionId;
    if (payload !== undefined) updates.payload_respuesta = payload;

    const { error } = await this.admin
      .from('pagos')
      .update(updates)
      .eq('id', id);

    if (error) {
      this.logger.error(`Error al actualizar estado de pago ${id}: ${error.message}`);
      throw new Error(`Error al actualizar estado de pago: ${error.message}`);
    }
  }

  async actualizarEstadoServicioYPago(
    servicioId: string,
    estado: EstadoPago,
    transaccionId?: string,
    payload?: unknown,
  ): Promise<void> {
    // 1. Actualizar servicios.estado_pago
    const { error: errSvc } = await this.admin
      .from('servicios')
      .update({ estado_pago: estado })
      .eq('id', servicioId);

    if (errSvc) {
      this.logger.error(`Error al actualizar estado_pago en servicio ${servicioId}: ${errSvc.message}`);
      throw new Error(`Error al actualizar estado_pago en servicio: ${errSvc.message}`);
    }

    // 2. Actualizar pagos.estado
    const updatesPago: Record<string, unknown> = {
      estado,
      updated_at: new Date().toISOString(),
    };
    if (transaccionId) updatesPago.transaccion_id = transaccionId;
    if (payload !== undefined) updatesPago.payload_respuesta = payload;

    const { error: errPago } = await this.admin
      .from('pagos')
      .update(updatesPago)
      .eq('servicio_id', servicioId);

    if (errPago) {
      this.logger.error(`Error al actualizar estado en pagos para servicio ${servicioId}: ${errPago.message}`);
      throw new Error(`Error al actualizar pagos: ${errPago.message}`);
    }
  }
}
