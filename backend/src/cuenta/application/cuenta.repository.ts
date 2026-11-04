import type { CodigoBloqueo } from '../domain/codigos.js';

// anonimizar_cuenta encontró la cuenta fuera de «eliminando»: otra llamada simultánea ya la terminó (o la devolvió a su
// estado por un bloqueo tardío). No es un fallo del sistema: la eliminación se vuelve a evaluar desde el principio.
export class CuentaNoEnEliminacionError extends Error {
  constructor() {
    super('La cuenta ya no está en eliminación');
    this.name = 'CuentaNoEnEliminacionError';
  }
}

export type CanalSolicitud = 'app' | 'web';
export type RolCuenta = 'cliente' | 'conductor';
// 'foto_perfil' (HU44): borrado de la foto de perfil, entre Didit y la anonimización.
export type PasoEliminacion = 'didit' | 'foto_perfil' | 'anonimizar' | 'auth' | 'cerrar';

export type ResultadoInicio =
  | { tipo: 'iniciada'; solicitudId: string }
  | { tipo: 'bloqueo'; codigo: CodigoBloqueo }
  | { tipo: 'eliminada' }
  // La migración 2 aún no se ejecutó: queda alguna FK hacia auth.users. No se tocó nada.
  | { tipo: 'esquema_no_listo' };

export type ResultadoAnonimizacion = { ok: true } | { bloqueo: CodigoBloqueo };

// Revocar la autorización biométrica (entrega 2): lo que devuelve la función SQL revocar_biometria.
export type ResultadoRevocacionRepo =
  | { tipo: 'revocada'; solicitudId: string }
  | { tipo: 'ya_desactivada' }
  | { tipo: 'bloqueo'; codigo: CodigoBloqueo }
  // La cuenta está eliminándose o ya se eliminó: no se puede revocar.
  | { tipo: 'no_disponible'; estado: 'eliminando' | 'eliminada' };

export type CodigoErrorReactivacion = 'NO_DESACTIVADA' | 'REACEPTACION_BIOMETRICA_PENDIENTE' | 'VERIFICACION_PENDIENTE';
export type ResultadoReactivacion = { tipo: 'ok' } | { tipo: 'error'; codigo: CodigoErrorReactivacion };

export interface SolicitudDiditPendiente {
  id: string;
  sesiones: string[];
}

export interface FiltroSolicitudes {
  estado?: 'en_proceso' | 'completada' | 'fallida' | 'rechazada';
  tipo?: 'eliminacion' | 'revocacion' | 'reactivacion';
  diditPendiente?: boolean;
}

// Lo que ve el administrador: sin UUID de la persona ni ids de sesión de Didit.
export interface SolicitudResumen {
  id: string;
  tipo: string;
  canal: string;
  estado: string;
  rol: string | null;
  codigoRechazo: string | null;
  pasoFallido: string | null;
  solicitadaAt: string;
  atendidaAt: string | null;
  diditPendiente: boolean;
  diditIntentos: number;
  diditUltimoError: string | null;
  diditConfirmadoAt: string | null;
  diditRequiereAtencion: boolean;
}

// Puerto sobre las funciones SQL de la HU33 (design.md §3). Cada método es una llamada; las transacciones viven en SQL.
export abstract class CuentaRepository {
  abstract iniciarEliminacion(userId: string, rol: RolCuenta | null, canal: CanalSolicitud): Promise<ResultadoInicio>;
  abstract sesionesPendientes(solicitudId: string): Promise<string[]>;
  abstract confirmarSesionDidit(solicitudId: string, sesionId: string): Promise<void>;
  abstract falloDidit(solicitudId: string, codigo: string): Promise<void>;
  abstract anonimizar(userId: string, solicitudId: string): Promise<ResultadoAnonimizacion>;
  abstract cerrarEliminacion(userId: string, solicitudId: string): Promise<void>;
  abstract marcarFallida(solicitudId: string, paso: PasoEliminacion): Promise<void>;
  abstract diditPendiente(solicitudId: string): Promise<boolean>;

  // Entrega 2: revocar la autorización biométrica, registrar la nueva aceptación y reactivar.
  abstract revocarBiometria(userId: string, rol: RolCuenta, canal: CanalSolicitud): Promise<ResultadoRevocacionRepo>;
  // true si quedó registrada; false si la cuenta no está desactivada.
  abstract registrarReaceptacion(userId: string, version: string): Promise<boolean>;
  abstract reactivarCuenta(userId: string): Promise<ResultadoReactivacion>;

  // Tareas programadas y lectura del administrador.
  abstract solicitudesConDiditPendiente(): Promise<SolicitudDiditPendiente[]>;
  abstract purgarEliminadas(dias: number): Promise<number>;
  abstract listarSolicitudes(filtro: FiltroSolicitudes): Promise<SolicitudResumen[]>;
}
