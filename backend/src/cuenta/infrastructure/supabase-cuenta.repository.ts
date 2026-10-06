import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  CuentaRepository,
  CuentaNoEnEliminacionError,
  type CanalSolicitud,
  type FiltroSolicitudes,
  type CodigoErrorReactivacion,
  type PasoEliminacion,
  type ResultadoAnonimizacion,
  type ResultadoReactivacion,
  type ResultadoRevocacionRepo,
  type ResultadoInicio,
  type RolCuenta,
  type SolicitudDiditPendiente,
  type SolicitudResumen,
} from '../application/cuenta.repository.js';
import { esCodigoBloqueo } from '../domain/codigos.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const POSTGRES_CLAVE_DUPLICADA = '23505';

const COLUMNAS_RESUMEN =
  'id, tipo, canal, estado, rol, codigo_rechazo, paso_fallido, solicitada_at, atendida_at, didit_pendiente, ' +
  'didit_intentos, didit_ultimo_error, didit_confirmado_at, didit_requiere_atencion';

type Json = Record<string, unknown> | null;

// Llama a las funciones SQL de la migración 1 con la llave de servicio (solo el backend la tiene).
// Los errores llevan solo el nombre de la función y el código de Postgres: nunca datos de la persona.
@Injectable()
export class SupabaseCuentaRepository extends CuentaRepository {
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: SIN_SESION },
    );
  }

  async iniciarEliminacion(userId: string, rol: RolCuenta | null, canal: CanalSolicitud): Promise<ResultadoInicio> {
    // Dos llamadas simultáneas: la segunda choca con el índice único de la solicitud abierta (23505) y se repite una vez.
    for (let intento = 0; intento < 2; intento++) {
      const { data, error } = await this.admin.rpc('iniciar_eliminacion', {
        p_user_id: userId,
        p_rol: rol,
        p_canal: canal,
      });
      if (error?.code === POSTGRES_CLAVE_DUPLICADA && intento === 0) continue;
      if (error) throw this.fallo('iniciar_eliminacion', error.code);
      return this.aResultadoInicio(data as Json);
    }
    throw this.fallo('iniciar_eliminacion', POSTGRES_CLAVE_DUPLICADA);
  }

  async sesionesPendientes(solicitudId: string): Promise<string[]> {
    const { data, error } = await this.admin
      .from('solicitudes_eliminacion')
      .select('didit_sesiones_pendientes')
      .eq('id', solicitudId)
      .single();
    if (error) throw this.fallo('leer las sesiones pendientes', error.code);
    return ((data as { didit_sesiones_pendientes: string[] | null }).didit_sesiones_pendientes ?? []).slice();
  }

  async confirmarSesionDidit(solicitudId: string, sesionId: string): Promise<void> {
    const { error } = await this.admin.rpc('confirmar_sesion_didit', { p_solicitud_id: solicitudId, p_sesion: sesionId });
    if (error) throw this.fallo('confirmar_sesion_didit', error.code);
  }

  async falloDidit(solicitudId: string, codigo: string): Promise<void> {
    const { error } = await this.admin.rpc('fallo_didit', { p_solicitud_id: solicitudId, p_codigo: codigo });
    if (error) throw this.fallo('fallo_didit', error.code);
  }

  async anonimizar(userId: string, solicitudId: string): Promise<ResultadoAnonimizacion> {
    const { data, error } = await this.admin.rpc('anonimizar_cuenta', { p_user_id: userId, p_solicitud_id: solicitudId });
    // La función lanza ANONIMIZAR_SIN_INICIAR cuando la cuenta ya no está «eliminando» (otra llamada simultánea la terminó).
    if (error?.message === 'ANONIMIZAR_SIN_INICIAR') throw new CuentaNoEnEliminacionError();
    if (error) throw this.fallo('anonimizar_cuenta', error.code);
    const resultado = data as Json;
    if (resultado && esCodigoBloqueo(resultado.bloqueo)) return { bloqueo: resultado.bloqueo };
    if (resultado?.ok === true) return { ok: true };
    throw new Error('anonimizar_cuenta devolvió una respuesta inesperada');
  }

  async cerrarEliminacion(userId: string, solicitudId: string): Promise<void> {
    const { error } = await this.admin.rpc('cerrar_eliminacion', { p_user_id: userId, p_solicitud_id: solicitudId });
    if (error) throw this.fallo('cerrar_eliminacion', error.code);
  }

  async marcarFallida(solicitudId: string, paso: PasoEliminacion): Promise<void> {
    const { error } = await this.admin
      .from('solicitudes_eliminacion')
      .update({ estado: 'fallida', paso_fallido: paso })
      .eq('id', solicitudId)
      .neq('estado', 'completada');
    if (error) throw this.fallo('marcar la solicitud como fallida', error.code);
  }

  async diditPendiente(solicitudId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('solicitudes_eliminacion')
      .select('didit_pendiente')
      .eq('id', solicitudId)
      .single();
    if (error) throw this.fallo('leer didit_pendiente', error.code);
    return (data as { didit_pendiente: boolean }).didit_pendiente === true;
  }

  async revocarBiometria(userId: string, rol: RolCuenta, canal: CanalSolicitud): Promise<ResultadoRevocacionRepo> {
    const { data, error } = await this.admin.rpc('revocar_biometria', { p_user_id: userId, p_rol: rol, p_canal: canal });
    if (error) throw this.fallo('revocar_biometria', error.code);
    const r = data as Json;
    if (esCodigoBloqueo(r?.bloqueo)) return { tipo: 'bloqueo', codigo: r.bloqueo };
    if (r?.ya_desactivada === true) return { tipo: 'ya_desactivada' };
    if (r?.estado === 'eliminando' || r?.estado === 'eliminada') return { tipo: 'no_disponible', estado: r.estado };
    if (typeof r?.solicitud_id === 'string') return { tipo: 'revocada', solicitudId: r.solicitud_id };
    throw new Error('revocar_biometria devolvió una respuesta inesperada');
  }

  async registrarReaceptacion(userId: string, version: string): Promise<boolean> {
    const { data, error } = await this.admin.rpc('registrar_reaceptacion', { p_user_id: userId, p_version: version });
    if (error) throw this.fallo('registrar_reaceptacion', error.code);
    const r = data as Json;
    if (r?.ok === true) return true;
    if (r?.error === 'NO_DESACTIVADA') return false;
    throw new Error('registrar_reaceptacion devolvió una respuesta inesperada');
  }

  async reactivarCuenta(userId: string): Promise<ResultadoReactivacion> {
    const { data, error } = await this.admin.rpc('reactivar_cuenta', { p_user_id: userId });
    if (error) throw this.fallo('reactivar_cuenta', error.code);
    const r = data as Json;
    if (r?.ok === true) return { tipo: 'ok' };
    const codigos: readonly string[] = ['NO_DESACTIVADA', 'REACEPTACION_BIOMETRICA_PENDIENTE', 'VERIFICACION_PENDIENTE'];
    if (typeof r?.error === 'string' && codigos.includes(r.error)) return { tipo: 'error', codigo: r.error as CodigoErrorReactivacion };
    throw new Error('reactivar_cuenta devolvió una respuesta inesperada');
  }

  async solicitudesConDiditPendiente(): Promise<SolicitudDiditPendiente[]> {
    const { data, error } = await this.admin
      .from('solicitudes_eliminacion')
      .select('id, didit_sesiones_pendientes')
      .eq('didit_pendiente', true);
    if (error) throw this.fallo('leer los borrados pendientes en Didit', error.code);
    return (data as { id: string; didit_sesiones_pendientes: string[] | null }[]).map((f) => ({
      id: f.id,
      sesiones: f.didit_sesiones_pendientes ?? [],
    }));
  }

  async purgarEliminadas(dias: number): Promise<number> {
    const { data, error } = await this.admin.rpc('purgar_cuentas_eliminadas', { p_dias: dias });
    if (error) throw this.fallo('purgar_cuentas_eliminadas', error.code);
    return typeof data === 'number' ? data : 0;
  }

  async listarSolicitudes(filtro: FiltroSolicitudes): Promise<SolicitudResumen[]> {
    let consulta = this.admin.from('solicitudes_eliminacion').select(COLUMNAS_RESUMEN);
    if (filtro.estado) consulta = consulta.eq('estado', filtro.estado);
    if (filtro.tipo) consulta = consulta.eq('tipo', filtro.tipo);
    if (filtro.diditPendiente !== undefined) consulta = consulta.eq('didit_pendiente', filtro.diditPendiente);
    const { data, error } = await consulta.order('solicitada_at', { ascending: false }).limit(200);
    if (error) throw this.fallo('listar las solicitudes', error.code);
    return (data as unknown as Record<string, unknown>[]).map((f) => ({
      id: f.id as string,
      tipo: f.tipo as string,
      canal: f.canal as string,
      estado: f.estado as string,
      rol: (f.rol as string | null) ?? null,
      codigoRechazo: (f.codigo_rechazo as string | null) ?? null,
      pasoFallido: (f.paso_fallido as string | null) ?? null,
      solicitadaAt: f.solicitada_at as string,
      atendidaAt: (f.atendida_at as string | null) ?? null,
      diditPendiente: f.didit_pendiente === true,
      diditIntentos: Number(f.didit_intentos ?? 0),
      diditUltimoError: (f.didit_ultimo_error as string | null) ?? null,
      diditConfirmadoAt: (f.didit_confirmado_at as string | null) ?? null,
      diditRequiereAtencion: f.didit_requiere_atencion === true,
    }));
  }

  private aResultadoInicio(data: Json): ResultadoInicio {
    if (data?.error === 'ESQUEMA_NO_LISTO') return { tipo: 'esquema_no_listo' };
    if (data?.estado === 'eliminada') return { tipo: 'eliminada' };
    if (esCodigoBloqueo(data?.bloqueo)) return { tipo: 'bloqueo', codigo: data.bloqueo };
    if (typeof data?.solicitud_id === 'string') return { tipo: 'iniciada', solicitudId: data.solicitud_id };
    throw new Error('iniciar_eliminacion devolvió una respuesta inesperada');
  }

  private fallo(que: string, codigo: string | undefined): Error {
    return new Error(`${que} falló (${codigo ?? 'sin código'})`);
  }
}
