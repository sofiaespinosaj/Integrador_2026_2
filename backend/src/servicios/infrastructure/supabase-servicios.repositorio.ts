import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ESTADOS_NO_ACTIVOS, TOPE_LISTA_SERVICIOS } from '../domain/reglas-solicitud.js';
import type {
  ClienteDelUsuario,
  DatosActualizacion,
  DatosNuevoServicio,
  FiltroServicios,
  ServicioDetalleGuardado,
  ServicioGuardado,
} from '../domain/servicio.js';
import type { ServicioTracking, UltimaUbicacionConductor } from '../domain/servicio-tracking.js';
import {
  IdDuplicadoError,
  LavaderoNoDisponibleError,
  ServiciosRepositorio,
  TipoLavadoNoDisponibleError,
} from '../domain/servicios.repositorio.js';

// Columnas que devuelve el INSERT y las lecturas (el INSERT devuelve el precio que dejó el trigger).
const COLUMNAS_SERVICIO =
  'id, estado, estado_pago, cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida, ' +
  'latitud_recogida, longitud_recogida, indicaciones_acceso, notas, precio, created_at, tipos_lavado(nombre)';

// Columnas de la lista y el detalle (HU06, ampliación): sin coordenadas ni conductor ni lavadero.
const COLUMNAS_DETALLE =
  'id, estado, estado_pago, cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida, ' +
  'indicaciones_acceso, notas, precio, created_at, tipos_lavado(nombre), vehiculos(placa, marca, linea)';

const POSTGRES_CLAVE_DUPLICADA = '23505';
const POSTGRES_LLAVE_FORANEA = '23503';
const POSTGRES_EXCEPCION_DE_TRIGGER = 'P0001';

interface FilaServicio {
  id: string;
  estado: string;
  estado_pago?: string;
  cliente_id: string;
  vehiculo_id: string;
  tipo_lavado_id: string;
  fecha_hora_recogida: string;
  direccion_recogida: string;
  latitud_recogida: number;
  longitud_recogida: number;
  indicaciones_acceso: string | null;
  notas?: string | null;
  precio: number | string;
  created_at: string;
  // Relación muchos-a-uno: PostgREST la entrega como objeto (se acepta también una lista de uno).
  tipos_lavado: { nombre: string } | { nombre: string }[] | null;
}

type RelacionUno<T> = T | T[] | null;

export interface FilaDetalle {
  id: string;
  estado: string;
  estado_pago?: string;
  cliente_id: string;
  vehiculo_id: string;
  tipo_lavado_id: string;
  fecha_hora_recogida: string;
  direccion_recogida: string;
  indicaciones_acceso: string | null;
  notas?: string | null;
  precio: number | string;
  created_at: string;
  tipos_lavado: RelacionUno<{ nombre: string }>;
  vehiculos: RelacionUno<{ placa: string; marca: string; linea: string }>;
}

interface FilaServicioTracking {
  id: string;
  estado: string;
  direccion_recogida: string;
  latitud_recogida: number;
  longitud_recogida: number;
  direccion_entrega: string | null;
  latitud_entrega: number | null;
  longitud_entrega: number | null;
  indicaciones_acceso: string | null;
  notas?: string | null;
  conductor_id: string | null;
  lavadero_id: string | null;
  vehiculo_id: string | null;
}

interface FilaConductorTracking {
  id: string;
  nombre: string;
  apellido: string;
}

interface FilaVehiculoTracking {
  placa: string;
  marca: string;
  linea: string;
}

interface FilaLavaderoTracking {
  id: string;
  nombre: string;
  direccion: string | null;
  latitud: number | null;
  longitud: number | null;
}

interface ErrorPostgrest {
  code?: string;
  message?: string;
  details?: string;
}

// Convierte la fila tal como la entrega la base a la respuesta de la API (camelCase, precio número,
// fechas ISO en UTC).
export function filaAServicio(fila: FilaServicio): ServicioGuardado {
  const tipo = Array.isArray(fila.tipos_lavado) ? fila.tipos_lavado[0] : fila.tipos_lavado;
  return {
    id: fila.id,
    estado: fila.estado,
    estadoPago: (fila.estado_pago as 'pendiente' | 'pagado' | 'fallido' | 'reembolsado') || 'pendiente',
    clienteId: fila.cliente_id,
    tipoLavado: { id: fila.tipo_lavado_id, nombre: tipo?.nombre ?? '' },
    precio: Number(fila.precio),
    vehiculoId: fila.vehiculo_id,
    direccion: fila.direccion_recogida,
    latitud: fila.latitud_recogida,
    longitud: fila.longitud_recogida,
    fechaHoraRecogida: new Date(fila.fecha_hora_recogida).toISOString(),
    indicacionesAcceso: fila.indicaciones_acceso ?? null,
    notas: fila.notas ?? null,
    creadoAt: new Date(fila.created_at).toISOString(),
  };
}

const unica = <T>(relacion: RelacionUno<T>): T | null => (Array.isArray(relacion) ? (relacion[0] ?? null) : relacion);

// Fila del detalle → respuesta de la API (camelCase, precio número, fechas ISO en UTC), sin las acciones.
export function filaADetalle(fila: FilaDetalle): ServicioDetalleGuardado {
  const tipo = unica(fila.tipos_lavado);
  const vehiculo = unica(fila.vehiculos);
  return {
    id: fila.id,
    estado: fila.estado,
    estadoPago: (fila.estado_pago as 'pendiente' | 'pagado' | 'fallido' | 'reembolsado') || 'pendiente',
    clienteId: fila.cliente_id,
    tipoLavado: { id: fila.tipo_lavado_id, nombre: tipo?.nombre ?? '' },
    precio: Number(fila.precio),
    vehiculo: {
      id: fila.vehiculo_id,
      placa: vehiculo?.placa ?? '',
      marca: vehiculo?.marca ?? '',
      linea: vehiculo?.linea ?? '',
    },
    direccion: fila.direccion_recogida,
    fechaHoraRecogida: new Date(fila.fecha_hora_recogida).toISOString(),
    indicacionesAcceso: fila.indicaciones_acceso ?? null,
    notas: fila.notas ?? null,
    creadoAt: new Date(fila.created_at).toISOString(),
  };
}

// Adaptador de la HU06 con la llave de servicio (como HU03): el servicio se crea solo desde el backend.
// Privacidad: los registros llevan solo el código de la base, nunca la fila ni sus detalles (la dirección,
// las coordenadas y las indicaciones son datos personales).
@Injectable()
export class SupabaseServiciosRepositorio extends ServiciosRepositorio {
  private readonly logger = new Logger(SupabaseServiciosRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async buscarClientePorUsuario(userId: string): Promise<ClienteDelUsuario | null> {
    const { data, error } = await this.admin
      .from('clientes')
      .select('id, rostro_verificado')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.fallar('leer el cliente', error);
    if (!data) return null;
    const fila = data as { id: string; rostro_verificado: boolean | null };
    return { id: fila.id, identidadVerificada: fila.rostro_verificado === true };
  }

  async buscarPorId(id: string): Promise<ServicioGuardado | null> {
    const { data, error } = await this.admin.from('servicios').select(COLUMNAS_SERVICIO).eq('id', id).maybeSingle();
    if (error) this.fallar('buscar el servicio', error);
    return data ? filaAServicio(data as unknown as FilaServicio) : null;
  }

  async vehiculoEsDelCliente(vehiculoId: string, clienteId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('vehiculos')
      .select('id')
      .eq('id', vehiculoId)
      .eq('cliente_id', clienteId)
      .maybeSingle();
    if (error) this.fallar('comprobar el vehículo', error);
    return data !== null;
  }

  async tipoLavadoActivo(tipoLavadoId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('tipos_lavado')
      .select('id')
      .eq('id', tipoLavadoId)
      .eq('activo', true)
      .maybeSingle();
    if (error) this.fallar('comprobar el tipo de lavado', error);
    return data !== null;
  }

  async lavaderoActivo(lavaderoId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('lavaderos')
      .select('id')
      .eq('id', lavaderoId)
      .eq('estado', 'activo')
      .maybeSingle();
    if (error) this.fallar('comprobar el lavadero', error);
    return data !== null;
  }

  async contarActivas(clienteId: string): Promise<number> {
    const { count, error } = await this.admin
      .from('servicios')
      .select('id', { count: 'exact', head: true })
      .eq('cliente_id', clienteId)
      .not('estado', 'in', `(${ESTADOS_NO_ACTIVOS.join(',')})`);
    if (error) this.fallar('contar los servicios activos', error);
    return count ?? 0;
  }

  async crear(datos: DatosNuevoServicio): Promise<ServicioGuardado> {
    // Sin `precio`: el trigger servicios_precio lo copia de tipos_lavado antes de validar NOT NULL.
    // La entrega es igual a la recogida (decisión provisional de la HU06).
    const fila = {
      id: datos.id,
      cliente_id: datos.clienteId,
      vehiculo_id: datos.vehiculoId,
      tipo_lavado_id: datos.tipoLavadoId,
      lavadero_id: datos.lavaderoId ?? null,
      fecha_hora_recogida: datos.fechaHoraRecogida,
      direccion_recogida: datos.direccion,
      latitud_recogida: datos.latitud,
      longitud_recogida: datos.longitud,
      indicaciones_acceso: datos.indicacionesAcceso,
      notas: datos.notas,
      direccion_entrega: datos.direccion,
      latitud_entrega: datos.latitud,
      longitud_entrega: datos.longitud,
      estado: 'solicitado',
    };
    const { data, error } = await this.admin.from('servicios').insert(fila).select(COLUMNAS_SERVICIO).single();

    if (error) {
      const e = error as ErrorPostgrest;
      if (e.code === POSTGRES_CLAVE_DUPLICADA) throw new IdDuplicadoError();
      if (e.code === POSTGRES_LLAVE_FORANEA) {
        if (e.message?.includes('lavaderos') || e.details?.includes('lavaderos') || e.message?.includes('lavadero_id')) {
          throw new LavaderoNoDisponibleError();
        }
        if (e.message?.includes('tipos_lavado') || e.details?.includes('tipos_lavado')) {
          throw new TipoLavadoNoDisponibleError();
        }
      }
      // El trigger de precio lanza un RAISE EXCEPTION (P0001) si el tipo no existe o no está activo.
      if (e.code === POSTGRES_EXCEPCION_DE_TRIGGER && e.message?.includes('tipo de lavado')) {
        throw new TipoLavadoNoDisponibleError();
      }
      this.fallar('crear el servicio', error);
    }
    return filaAServicio(data as unknown as FilaServicio);
  }

  async listarDelCliente(clienteId: string, filtro: FiltroServicios): Promise<ServicioDetalleGuardado[]> {
    const base = this.admin.from('servicios').select(COLUMNAS_DETALLE).eq('cliente_id', clienteId);
    const noActivos = `(${ESTADOS_NO_ACTIVOS.join(',')})`;
    const { data, error } =
      filtro === 'activos'
        ? await base
            .not('estado', 'in', noActivos)
            .order('fecha_hora_recogida', { ascending: true })
            .limit(TOPE_LISTA_SERVICIOS)
        : await base
            .in('estado', [...ESTADOS_NO_ACTIVOS])
            .order('fecha_hora_recogida', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(TOPE_LISTA_SERVICIOS);
    if (error) this.fallar('listar los servicios', error);
    return ((data ?? []) as unknown as FilaDetalle[]).map(filaADetalle);
  }

  async buscarDetalle(id: string, clienteId: string): Promise<ServicioDetalleGuardado | null> {
    const { data, error } = await this.admin
      .from('servicios')
      .select(COLUMNAS_DETALLE)
      .eq('id', id)
      .eq('cliente_id', clienteId)
      .maybeSingle();
    if (error) this.fallar('buscar el servicio', error);
    return data ? filaADetalle(data as unknown as FilaDetalle) : null;
  }

  async actualizar(datos: DatosActualizacion): Promise<ServicioDetalleGuardado | null> {
    const { cambios } = datos;
    const cambio: Record<string, unknown> = {};
    if (cambios.direccion !== undefined && cambios.latitud !== undefined && cambios.longitud !== undefined) {
      // La entrega es igual a la recogida (decisión provisional de la HU06).
      cambio.direccion_recogida = cambios.direccion;
      cambio.latitud_recogida = cambios.latitud;
      cambio.longitud_recogida = cambios.longitud;
      cambio.direccion_entrega = cambios.direccion;
      cambio.latitud_entrega = cambios.latitud;
      cambio.longitud_entrega = cambios.longitud;
    }
    if (cambios.fechaHoraRecogida !== undefined) cambio.fecha_hora_recogida = cambios.fechaHoraRecogida;
    if (cambios.indicacionesAcceso !== undefined) cambio.indicaciones_acceso = cambios.indicacionesAcceso;
    if (cambios.notas !== undefined) cambio.notas = cambios.notas;
    if (Object.keys(cambio).length === 0) throw new Error('No se pudo actualizar el servicio (sin cambios)');

    // Sin precio, estado ni updated_at. El WHERE comprueba cliente, estado y plazo en el mismo UPDATE.
    const { data, error } = await this.admin
      .from('servicios')
      .update(cambio)
      .eq('id', datos.id)
      .eq('cliente_id', datos.clienteId)
      .eq('estado', 'solicitado')
      .gte('fecha_hora_recogida', datos.limiteEdicion.toISOString())
      .select(COLUMNAS_DETALLE)
      .maybeSingle();
    if (error) this.fallar('actualizar el servicio', error);
    return data ? filaADetalle(data as unknown as FilaDetalle) : null;
  }

  // HU12 — Consulta de datos espaciales y telemetría para el seguimiento en mapa del cliente.
  async buscarTracking(id: string, clienteId: string): Promise<ServicioTracking | null> {
    const { data, error } = await this.admin
      .from('servicios')
      .select(
        'id, estado, direccion_recogida, latitud_recogida, longitud_recogida, ' +
        'direccion_entrega, latitud_entrega, longitud_entrega, ' +
        'indicaciones_acceso, conductor_id, lavadero_id, vehiculo_id',
      )
      .eq('id', id)
      .eq('cliente_id', clienteId)
      .maybeSingle();

    if (error) this.fallar('buscar el tracking del servicio', error);
    if (!data) return null;
    const svc = data as unknown as FilaServicioTracking;

    let ultimaUbicacion: UltimaUbicacionConductor | null = null;
    let cond: FilaConductorTracking | null = null;
    let veh: FilaVehiculoTracking | null = null;
    let lav: FilaLavaderoTracking | null = null;

    const ESTADOS_RASTREO_PERMITIDO = [
      'conductor_asignado',
      'en_camino_recogida',
      'inspeccion_inicial',
      'en_camino_lavadero',
      'en_lavadero',
      'lavado_en_proceso',
      'lavado_terminado',
      'en_camino_regreso',
    ];

    if (svc.conductor_id) {
      try {
        const { data: condData, error: condErr } = await this.admin
          .from('conductores')
          .select('id, nombre, apellido')
          .eq('id', svc.conductor_id)
          .maybeSingle();
        if (condErr) {
          this.logger.error(`Error consultando conductor ${svc.conductor_id}: ${condErr.message}`);
        } else if (condData) {
          cond = condData as unknown as FilaConductorTracking;
        }
      } catch (err: unknown) {
        this.logger.error(`Fallo inesperado al consultar conductor: ${err instanceof Error ? err.message : String(err)}`);
      }

      // HU12 / Privacidad: Solo devolver telemetría en vivo mientras el servicio esté en curso activo.
      // Cuando el vehículo es entregado, finalizado o cancelado, se protege la privacidad del conductor.
      if (ESTADOS_RASTREO_PERMITIDO.includes(svc.estado)) {
        try {
          // HU12: Solo telemetría asociada directamente a este servicio (no de otros servicios)
          const { data: ultUbic, error: ubicErr } = await this.admin
            .from('ubicaciones_conductor')
            .select('latitud, longitud, created_at')
            .eq('servicio_id', svc.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (ubicErr) {
            this.logger.error(`Error consultando ubicación del servicio ${svc.id}: ${ubicErr.message}`);
          } else if (
            ultUbic &&
            ultUbic.latitud !== null &&
            ultUbic.longitud !== null &&
            !Number.isNaN(Number(ultUbic.latitud)) &&
            !Number.isNaN(Number(ultUbic.longitud))
          ) {
            ultimaUbicacion = {
              latitud: Number(ultUbic.latitud),
              longitud: Number(ultUbic.longitud),
              fechaHora: new Date(ultUbic.created_at).toISOString(),
            };
          }
        } catch (err: unknown) {
          this.logger.error(`Fallo inesperado al consultar ubicación: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    if (svc.vehiculo_id) {
      try {
        const { data: vehData, error: vehErr } = await this.admin
          .from('vehiculos')
          .select('placa, marca, linea')
          .eq('id', svc.vehiculo_id)
          .maybeSingle();
        if (vehErr) {
          this.logger.error(`Error consultando vehículo ${svc.vehiculo_id}: ${vehErr.message}`);
        } else if (vehData) {
          veh = vehData as unknown as FilaVehiculoTracking;
        }
      } catch (err: unknown) {
        this.logger.error(`Fallo inesperado al consultar vehículo: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (svc.lavadero_id) {
      try {
        const { data: lavData, error: lavErr } = await this.admin
          .from('lavaderos')
          .select('id, nombre, direccion, latitud, longitud')
          .eq('id', svc.lavadero_id)
          .maybeSingle();
        if (lavErr) {
          this.logger.error(`Error consultando lavadero ${svc.lavadero_id}: ${lavErr.message}`);
        } else if (lavData) {
          lav = lavData as unknown as FilaLavaderoTracking;
        }
      } catch (err: unknown) {
        this.logger.error(`Fallo inesperado al consultar lavadero: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const dirEntrega = svc.direccion_entrega || svc.direccion_recogida || '';
    const latEntrega = svc.latitud_entrega !== null && svc.latitud_entrega !== undefined && !Number.isNaN(Number(svc.latitud_entrega))
      ? Number(svc.latitud_entrega)
      : Number(svc.latitud_recogida || 0);
    const lngEntrega = svc.longitud_entrega !== null && svc.longitud_entrega !== undefined && !Number.isNaN(Number(svc.longitud_entrega))
      ? Number(svc.longitud_entrega)
      : Number(svc.longitud_recogida || 0);

    return {
      servicioId: svc.id,
      estado: svc.estado,
      recogida: {
        direccion: svc.direccion_recogida || '',
        latitud: Number(svc.latitud_recogida || 0),
        longitud: Number(svc.longitud_recogida || 0),
      },
      entrega: {
        direccion: dirEntrega,
        latitud: latEntrega,
        longitud: lngEntrega,
      },
      indicacionesAcceso: svc.indicaciones_acceso ?? null,
      lavadero: lav
        ? {
            id: lav.id,
            nombre: lav.nombre,
            direccion: lav.direccion ?? null,
            latitud: lav.latitud ? Number(lav.latitud) : null,
            longitud: lav.longitud ? Number(lav.longitud) : null,
          }
        : null,
      conductor: cond
        ? {
            id: cond.id,
            nombre: cond.nombre,
            apellido: cond.apellido,
            telefono: null,
            vehiculo: veh
              ? {
                  placa: veh.placa,
                  marca: veh.marca,
                  linea: veh.linea,
                }
              : null,
          }
        : null,
      ultimaUbicacionConductor: ultimaUbicacion,
    };
  }

  // Solo el código de la base (no el mensaje ni los detalles, que pueden traer la fila con la dirección).
  private fallar(accion: string, error: ErrorPostgrest): never {
    this.logger.error(`No se pudo ${accion} (código ${error.code ?? 'desconocido'})`);
    throw new Error(`No se pudo ${accion} (código ${error.code ?? 'desconocido'})`);
  }
}
