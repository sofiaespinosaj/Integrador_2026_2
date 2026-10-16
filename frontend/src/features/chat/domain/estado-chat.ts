import type { MensajeUI, ModoChat } from './mensaje';

export function esChatEscrituraPermitida(modo: ModoChat): boolean {
  return modo === 'activo';
}

export function esChatSoloLectura(modo: ModoChat): boolean {
  return modo === 'solo_lectura';
}

export function formatearHoraMensaje(isoString: string): string {
  try {
    const fecha = new Date(isoString);
    if (isNaN(fecha.getTime())) return '';
    return fecha.toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

export function contarMensajesNoLeidos(mensajes: MensajeUI[], miUserId: string): number {
  return mensajes.filter(
    (m) => m.remitenteId !== miUserId && m.leidoAt === null,
  ).length;
}

// Advertencia local si el usuario intenta escribir un número celular
const PATRON_TELEFONO = /(?:(?:\+?57\s*)?[3][0-9]{2}[\s.-]?[0-9]{3}[\s.-]?[0-9]{4})|(?:\b\d{7,10}\b)/;

export function detectarTelefonoEnBorrador(texto: string): boolean {
  return PATRON_TELEFONO.test(texto);
}
