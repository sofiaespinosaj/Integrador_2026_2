import { describe, expect, it } from 'vitest';
import {
  contieneNumeroTelefono,
  determinarModoChat,
  ESTADOS_CHAT_ACTIVO,
  ESTADOS_CHAT_SOLO_LECTURA,
  motivoSegunModo,
  sanitizarPrivacidadContenido,
} from './reglas-chat.js';

describe('reglas-chat (HU23)', () => {
  describe('determinarModoChat', () => {
    it('deshabilita el chat en estado "solicitado" (sin conductor aún)', () => {
      expect(determinarModoChat('solicitado')).toBe('deshabilitado');
    });

    it.each(ESTADOS_CHAT_ACTIVO)(
      'habilita el chat en estado activo "%s"',
      (estado) => {
        expect(determinarModoChat(estado)).toBe('activo');
      },
    );

    it.each(ESTADOS_CHAT_SOLO_LECTURA)(
      'deja el chat en solo lectura en estado terminal "%s"',
      (estado) => {
        expect(determinarModoChat(estado)).toBe('solo_lectura');
      },
    );

    it('devuelve deshabilitado para estados desconocidos', () => {
      expect(determinarModoChat('desconocido')).toBe('deshabilitado');
    });
  });

  describe('motivoSegunModo', () => {
    it('entrega motivo de espera cuando está deshabilitado', () => {
      const motivo = motivoSegunModo('deshabilitado', 'solicitado');
      expect(motivo).toContain('conductor sea asignado');
    });

    it('entrega motivo de finalización o cancelación para solo lectura', () => {
      expect(motivoSegunModo('solo_lectura', 'cancelado')).toContain('cancelado');
      expect(motivoSegunModo('solo_lectura', 'servicio_finalizado')).toContain('ha finalizado');
    });

    it('devuelve null cuando el chat está activo', () => {
      expect(motivoSegunModo('activo', 'conductor_asignado')).toBeNull();
    });
  });

  describe('privacidad: protección de números telefónicos', () => {
    it('detecta y enmascara celulares colombianos de 10 dígitos', () => {
      const texto = 'Hola, mi número es 3123456789 para que me llame';
      expect(contieneNumeroTelefono(texto)).toBe(true);
      const sanitizado = sanitizarPrivacidadContenido(texto);
      expect(sanitizado).toBe('Hola, mi número es [teléfono oculto por seguridad] para que me llame');
      expect(sanitizado).not.toContain('3123456789');
    });

    it('detecta números con indicativo +57 y separadores', () => {
      const texto = 'Escríbame a +57 310 123 4567 si no estoy en la puerta';
      expect(contieneNumeroTelefono(texto)).toBe(true);
      const sanitizado = sanitizarPrivacidadContenido(texto);
      expect(sanitizado).toContain('[teléfono oculto por seguridad]');
      expect(sanitizado).not.toContain('310 123 4567');
    });

    it('detecta y enmascara números con espacios o símbolos entre cada dígito (técnicas de evasión)', () => {
      const textoEspacios = 'Mi número es 3 1 0 1 2 3 4 5 6 7 llámame';
      expect(contieneNumeroTelefono(textoEspacios)).toBe(true);
      expect(sanitizarPrivacidadContenido(textoEspacios)).toContain('[teléfono oculto por seguridad]');

      const textoPuntos = 'Escríbeme al 3.1.2.3.4.5.6.7.8.9 gracias';
      expect(contieneNumeroTelefono(textoPuntos)).toBe(true);
      expect(sanitizarPrivacidadContenido(textoPuntos)).toContain('[teléfono oculto por seguridad]');

      const textoBarras = 'Teléfono: 300/123/4567';
      expect(contieneNumeroTelefono(textoBarras)).toBe(true);
      expect(sanitizarPrivacidadContenido(textoBarras)).toContain('[teléfono oculto por seguridad]');
    });

    it('detecta números fijos de 7 a 10 dígitos', () => {
      const textoFijo = 'El fijo de la casa es 601 234 5678';
      expect(contieneNumeroTelefono(textoFijo)).toBe(true);
      expect(sanitizarPrivacidadContenido(textoFijo)).toContain('[teléfono oculto por seguridad]');
    });

    it('deja intactos textos normales sin secuencias numéricas personales', () => {
      const texto = 'Ya dejé las llaves en la portería con Don José en la torre 2 apto 401';
      const sanitizado = sanitizarPrivacidadContenido(texto);
      expect(sanitizado).toBe(texto);

      const direccion = 'Dirección: calle 127 # 45 - 20 en 15 minutos llego';
      expect(sanitizarPrivacidadContenido(direccion)).toBe(direccion);
    });
  });
});
