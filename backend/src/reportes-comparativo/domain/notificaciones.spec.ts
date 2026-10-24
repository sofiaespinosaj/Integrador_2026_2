import { describe, expect, it } from 'vitest';
import {
  TIPOS_NOTIFICACION_COMPARATIVO,
  notificacionComparativoConfirmado,
  notificacionComparativoDesacuerdo,
  notificacionComparativoResueltoParaCliente,
  notificacionComparativoResueltoParaConductor,
  notificacionComparativoValidado,
} from './notificaciones.js';

// HU19 · T52 · RH19-44 — Los textos de las notificaciones del reporte comparativo son FIJOS (sin datos personales) y llevan la ruta de la app a la que abren.
// La ruta cumple el CHECK de la tabla «notificaciones» (`^/[A-Za-z0-9/_%-]+$`, hasta 200 caracteres); título ≤ 120 y texto ≤ 300.
const S = '6f1c2a3b-0000-4000-8000-000000000001';
const TODAS = [
  notificacionComparativoConfirmado(S),
  notificacionComparativoValidado(S, false),
  notificacionComparativoValidado(S, true),
  notificacionComparativoDesacuerdo(S),
  notificacionComparativoResueltoParaCliente(S),
  notificacionComparativoResueltoParaConductor(S),
];

describe('los cuatro tipos nuevos', () => {
  it('son exactamente los que admite el CHECK de la migración D', () => {
    expect([...TIPOS_NOTIFICACION_COMPARATIVO]).toEqual(['comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto']);
  });
});

describe('a quién y a dónde', () => {
  it('«confirmado» va al CLIENTE y abre su pantalla del reporte final', () => {
    expect(notificacionComparativoConfirmado(S)).toMatchObject({ tipo: 'comparativo_confirmado', ruta: `/servicios/${S}/reporte-final` });
  });

  it('«validado», «desacuerdo» y «resuelto» para el conductor abren la pantalla del reporte comparativo del conductor', () => {
    for (const n of [notificacionComparativoValidado(S, false), notificacionComparativoDesacuerdo(S), notificacionComparativoResueltoParaConductor(S)]) {
      expect(n.ruta).toBe(`/reporte-comparativo/${S}`);
    }
  });

  it('«resuelto» para el cliente abre su pantalla del reporte final', () => {
    expect(notificacionComparativoResueltoParaCliente(S)).toMatchObject({ tipo: 'comparativo_resuelto', ruta: `/servicios/${S}/reporte-final` });
  });

  it('«validado» dice si fue con observaciones', () => {
    expect(notificacionComparativoValidado(S, true).texto).toMatch(/observaciones/);
    expect(notificacionComparativoValidado(S, false).texto).not.toMatch(/observaciones/);
  });

  it('«desacuerdo» avisa que la entrega queda en espera', () => {
    expect(notificacionComparativoDesacuerdo(S).texto).toMatch(/administraci[óo]n/i);
    expect(notificacionComparativoDesacuerdo(S).texto).toMatch(/espera/);
  });
});

describe('forma y privacidad', () => {
  it('cumplen los límites y el patrón de ruta de la tabla notificaciones', () => {
    for (const n of TODAS) {
      expect(n.titulo.length).toBeGreaterThan(0);
      expect(n.titulo.length).toBeLessThanOrEqual(120);
      expect(n.texto.length).toBeGreaterThan(0);
      expect(n.texto.length).toBeLessThanOrEqual(300);
      expect(n.ruta.length).toBeLessThanOrEqual(200);
      expect(n.ruta).toMatch(/^\/[A-Za-z0-9/_%-]+$/);
    }
  });

  it('el id va codificado en la ruta (nunca rompe el patrón)', () => {
    expect(notificacionComparativoConfirmado('a/b c').ruta).toBe('/servicios/a%2Fb%20c/reporte-final');
    expect(notificacionComparativoDesacuerdo('a/b c').ruta).toBe('/reporte-comparativo/a%2Fb%20c');
  });

  it('textos fijos: sin datos personales, sin porcentajes ni cifras, sin IA y sin la expresión que CA-25 reserva a la inspección final', () => {
    for (const n of TODAS) {
      const t = `${n.titulo} ${n.texto}`;
      expect(t).not.toMatch(/\d/);
      expect(t).not.toMatch(/inteligencia artificial|\bIA\b|confianza|proveedor/i);
      expect(t).not.toMatch(new RegExp('fotos ' + 'finales', 'i'));
      expect(t).not.toMatch(/undefined|null|NaN/);
    }
  });

  it('no dependen del servicio salvo por la ruta: el mismo texto para cualquier servicio', () => {
    expect(notificacionComparativoConfirmado('otro').texto).toBe(notificacionComparativoConfirmado(S).texto);
    expect(notificacionComparativoConfirmado('otro').titulo).toBe(notificacionComparativoConfirmado(S).titulo);
  });
});
