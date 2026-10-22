import type { AnguloVistaFinal, MotivoExcepcion, VistaInspeccionFinal } from './tiposFinal';

// HU18 · T28 — Dominio puro de la inspección FINAL en la app: qué se exige, qué falta, cuándo se puede registrar una excepción y cuándo el
// botón de entrega está habilitado. Todo en español y sin «NaN», «undefined» ni «null» en pantalla aunque falten datos.

const estaConfirmado = (a: AnguloVistaFinal) => a.estado === 'confirmada' || a.estado === 'con_advertencia';
const angulosDe = (v: VistaInspeccionFinal | null | undefined): AnguloVistaFinal[] => (Array.isArray(v?.angulos) ? (v as VistaInspeccionFinal).angulos : []);
const esPositivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

// Sobre los ángulos EXIGIDOS: cuántos hay, cuántos tienen foto confirmada y cuántos están justificados con una excepción.
export function conteoExigidos(v: VistaInspeccionFinal | null | undefined): { total: number; fotos: number; excepciones: number; cubiertos: number } {
  const exigidos = angulosDe(v).filter((a) => a.exigido === true);
  const fotos = exigidos.filter(estaConfirmado).length;
  const excepciones = exigidos.filter((a) => !estaConfirmado(a) && a.excepcion !== null && a.excepcion !== undefined).length;
  return { total: exigidos.length, fotos, excepciones, cubiertos: fotos + excepciones };
}

export function resumenFinal(v: VistaInspeccionFinal | null | undefined): string {
  if (!v || angulosDe(v).length === 0) return 'Aún no hay fotos finales';
  if (v.cerrada === true) return 'Inspección final cerrada';
  const { total, cubiertos } = conteoExigidos(v);
  if (total > 0 && cubiertos === total) return 'Todos los ángulos están listos para cerrar';
  return `${cubiertos} de ${total} ángulos listos`;
}

export function textoContadorExcepciones(v: VistaInspeccionFinal | null | undefined): string {
  const activas = typeof v?.excepcionesActivas === 'number' && Number.isFinite(v.excepcionesActivas) ? v.excepcionesActivas : 0;
  return esPositivo(v?.maxExcepciones) ? `Excepciones: ${activas} de ${v.maxExcepciones}` : `Excepciones: ${activas}`;
}

// Con la inspección CERRADA el contador «0 de 3» confunde (parece que faltaran excepciones): si no hubo ninguna dice «Sin excepciones»; si las
// hubo conserva «Excepciones: n de máx».
export function textoExcepcionesCerrada(v: VistaInspeccionFinal | null | undefined): string {
  const activas = typeof v?.excepcionesActivas === 'number' && Number.isFinite(v.excepcionesActivas) ? v.excepcionesActivas : 0;
  return activas > 0 ? textoContadorExcepciones(v) : 'Sin excepciones';
}

// El texto de un motivo sale del catálogo que entrega el servidor; un código que no está cae en un texto neutro.
export function textoMotivo(motivos: readonly MotivoExcepcion[] | null | undefined, codigo: string): string {
  const m = Array.isArray(motivos) ? motivos.find((x) => x.codigo === codigo) : undefined;
  return m?.texto ?? 'Motivo registrado';
}

// ¿Se puede registrar una excepción en este ángulo? (D5, D15). El backend y la base lo vuelven a comprobar: esto solo decide la interfaz.
export function puedeRegistrarExcepcion(v: VistaInspeccionFinal, a: AnguloVistaFinal): { permitido: boolean; motivo: string | null } {
  if (v.cerrada === true) return { permitido: false, motivo: 'La inspección final ya está cerrada.' };
  if (a.exigido !== true) return { permitido: false, motivo: 'Este ángulo no admite excepción.' };
  if (estaConfirmado(a)) return { permitido: false, motivo: 'Este ángulo ya tiene su foto.' };
  if (a.excepcion) return { permitido: false, motivo: 'Este ángulo ya tiene una excepción.' };
  if (esPositivo(v.maxExcepciones) && typeof v.excepcionesActivas === 'number' && v.excepcionesActivas >= v.maxExcepciones) {
    return { permitido: false, motivo: `Llegaste al máximo de ${v.maxExcepciones} excepciones. Toma las fotos que faltan o avisa a administración.` };
  }
  return { permitido: true, motivo: null };
}

// Avance resumido para la tarjeta del conductor y el botón de entrega.
export interface AvanceFinal {
  iniciada: boolean;
  cerrada: boolean;
  cubiertos: number;
  total: number;
  puedeCerrar: boolean;
}

export function avanceFinalDeVista(v: VistaInspeccionFinal | null | undefined): AvanceFinal | null {
  if (!v || !Array.isArray(v.angulos)) return null;
  const { total, cubiertos } = conteoExigidos(v);
  if (total === 0) return null;
  return { iniciada: v.iniciada === true, cerrada: v.cerrada === true, cubiertos, total, puedeCerrar: v.puedeCerrar === true };
}

// ---- Botón «Confirmar Entrega del Vehículo»: FALLA CERRADO (RH18-56, CA-22) -----------------------------------------------------------
// Solo se habilita con la inspección final COMPROBADA y CERRADA. Si la comprobación falla, está en curso o no trae datos, queda
// deshabilitado. Es una ayuda de interfaz: el candado real es el del backend y ES425.
export type ComprobacionFinal = 'cargando' | 'ok' | 'error';

export const MOTIVO_PRIMERO_CERRAR = 'Primero cierra la inspección final';
export const MOTIVO_NO_SE_PUDO_COMPROBAR = 'No se pudo comprobar la inspección final';
export const MOTIVO_COMPROBANDO = 'Comprobando la inspección final…';

export type AccionEntrega = 'ninguna' | 'abrir_final' | 'reintentar';

export function estadoBotonEntrega(
  comprobacion: ComprobacionFinal,
  avance: AvanceFinal | null,
): { habilitado: boolean; motivo: string | null; accion: AccionEntrega } {
  if (comprobacion === 'cargando') return { habilitado: false, motivo: MOTIVO_COMPROBANDO, accion: 'ninguna' };
  if (comprobacion === 'ok' && avance) {
    if (avance.cerrada === true) return { habilitado: true, motivo: null, accion: 'ninguna' };
    return { habilitado: false, motivo: MOTIVO_PRIMERO_CERRAR, accion: 'abrir_final' };
  }
  // 'error', «ok» sin datos o un valor desconocido: no se asume nada.
  return { habilitado: false, motivo: MOTIVO_NO_SE_PUDO_COMPROBAR, accion: 'reintentar' };
}

// ---- Punto de entrada a la inspección final desde el panel del conductor (D3) ------------------------------------------------------------
export interface DestinoInspeccionFinal {
  pathname: '/inspeccion-final/[servicioId]';
  params: { servicioId: string };
}

export function destinoDeInspeccionFinal(servicio: { id: string; estado: string } | null | undefined): DestinoInspeccionFinal | null {
  if (!servicio || typeof servicio.id !== 'string' || servicio.id.length === 0) return null;
  if (servicio.estado !== 'en_camino_regreso') return null;
  return { pathname: '/inspeccion-final/[servicioId]', params: { servicioId: servicio.id } };
}
