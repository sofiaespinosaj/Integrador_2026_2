import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ErrorInspeccion, traducirErrorBase } from '../application/errores-inspeccion.js';
import {
  InspeccionesRepositorio,
  type EntradaRegistrarToma,
  type InspeccionRegistro,
  type ProblemaGuardado,
  type ResultadoCierre,
  type ServicioParaInspeccion,
  type TomaRegistro,
} from '../application/inspecciones.repositorio.js';
import { ESTADOS_TOMA, type EstadoToma } from '../domain/reglas-captura.js';
import type { TipoInspeccion } from '../domain/tipo-inspeccion.js';

// HU13 · T27 — Repositorio de la inspección con Supabase y la LLAVE DE SERVICIO (solo existe en el backend): la app no toca estas
// tablas. Las reglas de evidencia (idempotencia, reemplazo, tope de intentos, cierre atómico) viven en las funciones hu13_* y en los
// triggers de la base; aquí solo se llaman y se traduce lo que devuelven. Todo error de la base sale como ErrorInspeccion (409/404/
// 503), nunca crudo ni como un 500. Privacidad: el registro lleva solo la operación y el código de la base, nunca el mensaje, los
// detalles ni las rutas.

const COLUMNAS_TOMA = 'id, inspeccion_id, angulo, intento, estado, foto_url, aceptable, problemas, con_advertencias, clave_toma, created_at';

type Json = Record<string, unknown>;
const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const roto = () => new ErrorInspeccion('NO_DISPONIBLE'); // una respuesta con una forma que no esperamos: 503, no un TypeError

function leerProblemas(valor: unknown): ProblemaGuardado[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((p) => (esObjeto(p) && typeof p.codigo === 'string' && typeof p.texto === 'string' ? [{ codigo: p.codigo, texto: p.texto }] : []));
}

function leerToma(fila: unknown): TomaRegistro {
  if (!esObjeto(fila)) throw roto();
  const { id, inspeccion_id: inspeccionId, angulo, intento, estado, foto_url: ruta, aceptable, con_advertencias: conAdvertencias, clave_toma: claveToma } = fila;
  if (
    typeof id !== 'string' ||
    typeof inspeccionId !== 'string' ||
    typeof angulo !== 'string' ||
    typeof intento !== 'number' ||
    typeof ruta !== 'string' ||
    typeof estado !== 'string' ||
    !(ESTADOS_TOMA as readonly string[]).includes(estado)
  ) {
    throw roto();
  }
  return {
    id,
    inspeccionId,
    angulo,
    intento,
    estado: estado as EstadoToma,
    ruta,
    aceptable: typeof aceptable === 'boolean' ? aceptable : null,
    problemas: leerProblemas(fila.problemas),
    conAdvertencias: conAdvertencias === true,
    claveToma: typeof claveToma === 'string' ? claveToma : null,
  };
}

function leerInspeccion(fila: unknown): InspeccionRegistro {
  if (!esObjeto(fila) || typeof fila.id !== 'string' || typeof fila.servicio_id !== 'string') throw roto();
  if (fila.estado !== 'en_curso' && fila.estado !== 'cerrada') throw roto();
  return {
    id: fila.id,
    servicioId: fila.servicio_id,
    estado: fila.estado,
    versionPlantilla: typeof fila.version_plantilla === 'number' ? fila.version_plantilla : null,
  };
}

@Injectable()
export class SupabaseInspeccionesRepositorio extends InspeccionesRepositorio {
  private readonly logger = new Logger(SupabaseInspeccionesRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  // Traduce el error de la base y lo lanza. Solo se registra lo que no se reconoce (503): la operación y el código.
  private fallar(operacion: string, error: unknown): never {
    const traducido = traducirErrorBase(error);
    if (traducido.code === 'NO_DISPONIBLE') {
      const codigo = esObjeto(error) && typeof error.code === 'string' ? error.code : 'sin código';
      this.logger.error(`Inspecciones: ${operacion} falló (código ${codigo})`);
    }
    throw traducido;
  }

  async obtenerServicio(servicioId: string): Promise<ServicioParaInspeccion | null> {
    const { data, error } = await this.admin.from('servicios').select('id, estado, conductor_id').eq('id', servicioId).maybeSingle();
    if (error) this.fallar('obtenerServicio', error);
    if (!esObjeto(data) || typeof data.id !== 'string' || typeof data.estado !== 'string') return null;

    let conductorUserId: string | null = null;
    if (typeof data.conductor_id === 'string') {
      const conductor = await this.admin.from('conductores').select('user_id').eq('id', data.conductor_id).maybeSingle();
      if (conductor.error) this.fallar('obtenerServicio', conductor.error);
      conductorUserId = esObjeto(conductor.data) && typeof conductor.data.user_id === 'string' ? conductor.data.user_id : null;
    }
    return { id: data.id, estado: data.estado, conductorUserId };
  }

  async obtenerInspeccion(servicioId: string, tipo: TipoInspeccion = 'inicial'): Promise<InspeccionRegistro | null> {
    const { data, error } = await this.admin
      .from('inspecciones')
      .select('id, servicio_id, estado, version_plantilla')
      .eq('servicio_id', servicioId)
      .eq('tipo', tipo)
      .maybeSingle();
    if (error) this.fallar('obtenerInspeccion', error);
    return data ? leerInspeccion(data) : null;
  }

  async abrirInspeccion(servicioId: string, tipo: TipoInspeccion = 'inicial'): Promise<InspeccionRegistro> {
    // Idempotente por (servicio_id, tipo): si ya existe no hace nada. El estado y los datos de cierre los pone la base (en curso).
    const { error } = await this.admin
      .from('inspecciones')
      .upsert({ servicio_id: servicioId, tipo }, { onConflict: 'servicio_id,tipo', ignoreDuplicates: true });
    if (error) this.fallar('abrirInspeccion', error);
    const inspeccion = await this.obtenerInspeccion(servicioId, tipo);
    if (!inspeccion) throw roto();
    return inspeccion;
  }

  async listarTomas(inspeccionId: string): Promise<TomaRegistro[]> {
    const { data, error } = await this.admin
      .from('inspeccion_fotos')
      .select(COLUMNAS_TOMA)
      .eq('inspeccion_id', inspeccionId)
      .order('created_at', { ascending: true })
      .order('intento', { ascending: true });
    if (error) this.fallar('listarTomas', error);
    return Array.isArray(data) ? data.map(leerToma) : [];
  }

  async obtenerToma(tomaId: string): Promise<TomaRegistro | null> {
    const { data, error } = await this.admin.from('inspeccion_fotos').select(COLUMNAS_TOMA).eq('id', tomaId).maybeSingle();
    if (error) this.fallar('obtenerToma', error);
    return data ? leerToma(data) : null;
  }

  async buscarTomaPorClave(claveToma: string): Promise<TomaRegistro | null> {
    const { data, error } = await this.admin.from('inspeccion_fotos').select(COLUMNAS_TOMA).eq('clave_toma', claveToma).maybeSingle();
    if (error) this.fallar('buscarTomaPorClave', error);
    return data ? leerToma(data) : null;
  }

  async registrarToma(entrada: EntradaRegistrarToma): Promise<{ repetida: boolean; toma: TomaRegistro }> {
    const { data, error } = await this.admin.rpc('hu13_registrar_toma', {
      p_inspeccion_id: entrada.inspeccionId,
      p_angulo: entrada.angulo,
      p_clave_toma: entrada.claveToma,
      p_ruta: entrada.ruta,
      p_metricas: entrada.metricas,
      p_aceptable: entrada.aceptable,
      p_problemas: entrada.problemas,
      p_max_intentos: entrada.maxIntentos,
    });
    if (error) this.fallar('registrarToma', error);
    if (!esObjeto(data) || typeof data.repetida !== 'boolean') throw roto();
    return { repetida: data.repetida, toma: leerToma(data.foto) };
  }

  async confirmarToma(tomaId: string, userId: string, conAdvertencias: boolean): Promise<TomaRegistro> {
    // Solo una toma «subida»; la hora de la confirmación la pone el trigger de la base.
    const { data, error } = await this.admin
      .from('inspeccion_fotos')
      .update({ estado: 'confirmada', confirmada_por: userId, con_advertencias: conAdvertencias })
      .eq('id', tomaId)
      .eq('estado', 'subida')
      .select(COLUMNAS_TOMA)
      .maybeSingle();
    if (error) this.fallar('confirmarToma', error);
    if (!data) throw new ErrorInspeccion('FOTO_NO_VIGENTE'); // otra petición se adelantó
    return leerToma(data);
  }

  async descartarToma(tomaId: string): Promise<TomaRegistro> {
    const { data, error } = await this.admin
      .from('inspeccion_fotos')
      .update({ estado: 'descartada' })
      .eq('id', tomaId)
      .eq('estado', 'subida')
      .select(COLUMNAS_TOMA)
      .maybeSingle();
    if (error) this.fallar('descartarToma', error);
    if (!data) throw new ErrorInspeccion('FOTO_NO_VIGENTE');
    return leerToma(data);
  }

  async cerrarInspeccion(inspeccionId: string, userId: string, obligatorios: readonly string[], version: number): Promise<ResultadoCierre> {
    const { data, error } = await this.admin.rpc('hu13_cerrar_inspeccion', {
      p_inspeccion_id: inspeccionId,
      p_actor: userId,
      p_obligatorios: [...obligatorios],
      p_version: version,
    });
    if (error) this.fallar('cerrarInspeccion', error);
    if (!esObjeto(data) || typeof data.cerrada !== 'boolean') throw roto();
    return {
      cerrada: data.cerrada,
      faltan: Array.isArray(data.faltan) ? data.faltan.filter((f): f is string => typeof f === 'string') : [],
      repetida: data.repetida === true,
    };
  }
}
