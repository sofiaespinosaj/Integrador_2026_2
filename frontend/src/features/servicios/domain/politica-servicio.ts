import { fechaLegible } from '@/core/legal/fecha';

// Política de servicio y cancelación (HU28): lo que el resumen pide antes de solicitar. Funciones puras: ninguna
// toca la red, ni guarda nada, ni usa el reloj del teléfono.

// Nombre del documento (el del archivo `legal/politica-servicio-cancelacion.md`, contrato de la HU32). El visor
// pide el texto al servidor con este slug: la app no lleva copia del texto.
export const SLUG_POLITICA_SERVICIO = 'politica-servicio-cancelacion';

// Códigos que acompañan a dos errores del backend (solo ellos llevan `code`).
export const CODIGO_POLITICA_PENDIENTE = 'POLITICA_SERVICIO_PENDIENTE';
export const CODIGO_VERSION_NO_VIGENTE = 'VERSION_NO_VIGENTE';

export const ETIQUETA_CASILLA = 'Acepto la política de servicio y cancelación';
export const ENLACE_POLITICA = 'Leer la política completa';

// Texto de la APP, no del documento legal. Lo cambiará la HU29 (cobro de la tarifa en lugar de bloqueo) y está
// pendiente de Credilondon. Fijo y siempre visible en el resumen (también cuando ya aceptó); no promete nada para
// menos de 2 horas.
export const TEXTO_CANCELACION = 'Puedes cancelar sin cargo hasta 2 horas antes de la recogida.';

export type FasePolitica = 'cargando' | 'error' | 'listo';

// Lo que devuelve GET /aceptaciones/estado?tipo=servicio, sin lo que la pantalla no usa.
export interface EstadoPolitica {
  aceptada: boolean;
  versionVigente: string;
  // Fecha y hora en que aceptó la versión vigente; nulo si no la aceptó.
  aceptadoAt: string | null;
}

function respuestaDe(error: unknown): { status?: unknown; code?: unknown } {
  const respuesta = (error as { response?: { status?: unknown; data?: { code?: unknown } } } | null | undefined)?.response;
  return { status: respuesta?.status, code: respuesta?.data?.code };
}

// 403 de POST /servicios: no aceptó la versión vigente (la política cambió, o nunca la aceptó).
export function esPoliticaPendiente(error: unknown): boolean {
  const { status, code } = respuestaDe(error);
  return status === 403 && code === CODIGO_POLITICA_PENDIENTE;
}

// 409 de POST /aceptaciones: la versión que se mostró ya no es la vigente.
export function esVersionNoVigente(error: unknown): boolean {
  const { status, code } = respuestaDe(error);
  return status === 409 && code === CODIGO_VERSION_NO_VIGENTE;
}

// «Solicitar servicio» solo se puede cuando se conoce el estado y (ya aceptó la vigente o marcó la casilla).
export function puedeSolicitarPolitica(fase: FasePolitica, estado: EstadoPolitica | null, marcada: boolean): boolean {
  if (fase !== 'listo' || estado === null) return false;
  return estado.aceptada || marcada;
}

export function mensajeVersionNueva(version: string): string {
  return `La política de servicio se actualizó (versión ${version}). Léela y acéptala para continuar`;
}

// «Aceptaste la política de servicio v1.0 el 5 de octubre de 2026». Sin fecha (o con una fecha que no se entiende)
// queda solo la versión.
export function textoAceptada(version: string, aceptadoAt: string | null): string {
  const base = `Aceptaste la política de servicio v${version}`;
  if (aceptadoAt === null || Number.isNaN(Date.parse(aceptadoAt))) return base;
  return `${base} el ${fechaLegible(aceptadoAt)}`;
}
