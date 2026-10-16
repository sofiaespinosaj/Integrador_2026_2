import type { ModoChat } from './mensaje.js';

// Estados en los que el chat está activo y permite el intercambio de mensajes en tiempo real
export const ESTADOS_CHAT_ACTIVO = [
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
] as const;

// Estados terminales donde el chat permanece en modo solo lectura
export const ESTADOS_CHAT_SOLO_LECTURA = [
  'servicio_finalizado',
  'cancelado',
] as const;

// Estado inicial donde aún no se puede chatear porque no hay conductor asignado
export const ESTADO_CHAT_DESHABILITADO = 'solicitado';

export function determinarModoChat(estadoServicio: string): ModoChat {
  if (ESTADOS_CHAT_ACTIVO.includes(estadoServicio as (typeof ESTADOS_CHAT_ACTIVO)[number])) {
    return 'activo';
  }
  if (ESTADOS_CHAT_SOLO_LECTURA.includes(estadoServicio as (typeof ESTADOS_CHAT_SOLO_LECTURA)[number])) {
    return 'solo_lectura';
  }
  return 'deshabilitado';
}

export function motivoSegunModo(modo: ModoChat, estadoServicio: string): string | null {
  switch (modo) {
    case 'deshabilitado':
      return 'El chat se habilitará automáticamente cuando un conductor sea asignado a tu servicio.';
    case 'solo_lectura':
      return estadoServicio === 'cancelado'
        ? 'El servicio fue cancelado. El chat se encuentra en modo solo lectura.'
        : 'El servicio ha finalizado. El chat se encuentra cerrado en modo solo lectura.';
    case 'activo':
    default:
      return null;
  }
}

// Criterio de Aceptación: "los números de teléfono personales no se exponen"
// Filtro de privacidad robusto contra técnicas de evasión (espacios entre dígitos,
// caracteres de puntuación como puntos, barras, guiones, paréntesis o indicativos internacionales).
// 1) Celulares colombianos que inician con 3 (10 dígitos en total), con indicativo (+57) opcional.
// 2) Secuencias numéricas disimuladas de 7 a 10 dígitos (fijos o móviles).
const PATRON_CELULAR_COL = /(?:\+?57[\s._\-\/\(\)]*)?3(?:[\s._\-\/\(\)]*\d){9}/gi;
const PATRON_NUMERO_7_A_10 = /\b\d(?:[\s._\-\/\(\)]*\d){6,9}\b/g;

export function sanitizarPrivacidadContenido(texto: string): string {
  if (!texto) return '';
  return texto
    .replace(PATRON_CELULAR_COL, '[teléfono oculto por seguridad]')
    .replace(PATRON_NUMERO_7_A_10, '[teléfono oculto por seguridad]');
}

export function contieneNumeroTelefono(texto: string): boolean {
  if (!texto) return false;
  // Reset lastIndex para patrones con flag global
  const regexCel = new RegExp(PATRON_CELULAR_COL.source, 'i');
  const regexGen = new RegExp(PATRON_NUMERO_7_A_10.source);
  return regexCel.test(texto) || regexGen.test(texto);
}

