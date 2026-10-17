import { describe, expect, it } from 'vitest';
import {
  contarMensajesNoLeidos,
  detectarTelefonoEnBorrador,
  esChatEscrituraPermitida,
  esChatSoloLectura,
  formatearHoraMensaje,
} from './estado-chat';
import type { MensajeUI } from './mensaje';

describe('estado-chat frontend (HU23)', () => {
  describe('esChatEscrituraPermitida y esChatSoloLectura', () => {
    it('permite escritura solo cuando el modo es activo', () => {
      expect(esChatEscrituraPermitida('activo')).toBe(true);
      expect(esChatEscrituraPermitida('deshabilitado')).toBe(false);
      expect(esChatEscrituraPermitida('solo_lectura')).toBe(false);
    });

    it('identifica correctamente el modo solo lectura', () => {
      expect(esChatSoloLectura('solo_lectura')).toBe(true);
      expect(esChatSoloLectura('activo')).toBe(false);
      expect(esChatSoloLectura('deshabilitado')).toBe(false);
    });
  });

  describe('formatearHoraMensaje', () => {
    it('formatea correctamente timestamp ISO', () => {
      const fecha = '2026-10-15T15:30:00.000Z';
      const formatted = formatearHoraMensaje(fecha);
      expect(formatted).toBeTruthy();
    });

    it('devuelve cadena vacía si el string no es fecha válida', () => {
      expect(formatearHoraMensaje('fecha-invalida')).toBe('');
    });
  });

  describe('contarMensajesNoLeidos', () => {
    it('cuenta solo los mensajes no leídos del otro participante', () => {
      const mensajes: MensajeUI[] = [
        {
          id: '1',
          servicioId: 's1',
          remitenteId: 'otro-user',
          remitenteNombre: 'Conductor',
          remitenteRol: 'conductor',
          contenido: 'Hola',
          leidoAt: null,
          createdAt: new Date().toISOString(),
        },
        {
          id: '2',
          servicioId: 's1',
          remitenteId: 'mi-user',
          remitenteNombre: 'Yo',
          remitenteRol: 'cliente',
          contenido: 'Ya salgo',
          leidoAt: null,
          createdAt: new Date().toISOString(),
        },
        {
          id: '3',
          servicioId: 's1',
          remitenteId: 'otro-user',
          remitenteNombre: 'Conductor',
          remitenteRol: 'conductor',
          contenido: 'Listo',
          leidoAt: '2026-10-15T10:00:00.000Z',
          createdAt: new Date().toISOString(),
        },
      ];

      expect(contarMensajesNoLeidos(mensajes, 'mi-user')).toBe(1);
    });
  });

  describe('detectarTelefonoEnBorrador', () => {
    it('detecta números celulares para prevenir exposición de teléfono', () => {
      expect(detectarTelefonoEnBorrador('mi número es 3001234567')).toBe(true);
      expect(detectarTelefonoEnBorrador('llámame al +57 312 999 8877')).toBe(true);
      expect(detectarTelefonoEnBorrador('número 320-111-2233')).toBe(true);
    });

    it('no alerta en mensajes ordinarios', () => {
      expect(detectarTelefonoEnBorrador('Ya entregué las llaves en portería')).toBe(false);
      expect(detectarTelefonoEnBorrador('El carro es blanco placa ABC123')).toBe(false);
    });
  });
});
