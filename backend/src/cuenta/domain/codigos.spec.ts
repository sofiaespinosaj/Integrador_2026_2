import { CODIGOS_BLOQUEO, MENSAJES, esCodigoBloqueo, mensajeBloqueo } from './codigos.js';

describe('códigos y mensajes de la cuenta', () => {
  it('hay exactamente tres bloqueos: la PQRS abierta NO bloquea', () => {
    expect([...CODIGOS_BLOQUEO]).toEqual(['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE']);
    expect(esCodigoBloqueo('PQRS_ABIERTA')).toBe(false);
    expect(esCodigoBloqueo(undefined)).toBe(false);
    expect(esCodigoBloqueo('PAGO_PENDIENTE')).toBe(true);
  });

  it('todos los mensajes están en español y ninguno queda vacío ni con undefined', () => {
    for (const [codigo, mensaje] of Object.entries(MENSAJES)) {
      expect(mensaje.length, codigo).toBeGreaterThan(10);
      expect(mensaje, codigo).not.toMatch(/undefined|NaN/);
    }
  });

  // HU29: la cancelación es posible en «solicitado», «conductor_asignado» y «en_camino_recogida» (sin bloqueo por plazo).
  it('SERVICIO_EN_CURSO dice que se puede cancelar si el conductor aún no llegó por el vehículo (texto aprobado)', () => {
    expect(MENSAJES.SERVICIO_EN_CURSO).toBe('Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine');
  });

  it('SERVICIOS_SOLICITADOS ya no habla de esperar a la hora de recogida ni de la regla de 2 h', () => {
    expect(MENSAJES.SERVICIOS_SOLICITADOS).toBe('Cancela tus servicios solicitados antes de continuar');
    expect(MENSAJES.SERVICIOS_SOLICITADOS).not.toMatch(/cuando pase la hora de recogida|2 horas/);
  });
  it('mensajeBloqueo: el conductor con un servicio en curso no ve la invitación a cancelar (no puede cancelar)', () => {
    expect(mensajeBloqueo('SERVICIO_EN_CURSO', 'conductor')).toBe('Tienes un servicio en curso. Podrás continuar cuando termine');
    expect(mensajeBloqueo('SERVICIO_EN_CURSO', 'conductor')).not.toMatch(/cancelar/);
  });

  it('mensajeBloqueo: cliente, sin rol o rol desconocido conservan el texto aprobado; los demás códigos no dependen del rol', () => {
    for (const rol of ['cliente', null, undefined] as const) {
      expect(mensajeBloqueo('SERVICIO_EN_CURSO', rol)).toBe(MENSAJES.SERVICIO_EN_CURSO);
    }
    for (const codigo of ['SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'] as const) {
      expect(mensajeBloqueo(codigo, 'conductor')).toBe(MENSAJES[codigo]);
    }
  });
});
