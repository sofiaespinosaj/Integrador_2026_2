import { CODIGOS_BLOQUEO, MENSAJES, esCodigoBloqueo } from './codigos.js';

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

  it('SERVICIO_EN_CURSO no promete que se pueda cancelar (depende de la HU29)', () => {
    expect(MENSAJES.SERVICIO_EN_CURSO).not.toMatch(/cancel/i);
  });

  it('SERVICIOS_SOLICITADOS avisa que podrá cancelar cuando pase la hora de recogida (regla de 2 h de la HU06)', () => {
    expect(MENSAJES.SERVICIOS_SOLICITADOS).toMatch(/cuando pase la hora de recogida/);
  });
});
