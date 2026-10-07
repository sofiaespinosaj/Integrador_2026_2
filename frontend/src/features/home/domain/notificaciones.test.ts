import { describe, expect, it } from 'vitest';
import { indicadorNotificaciones } from './notificaciones';

describe('indicadorNotificaciones', () => {
  it.each([undefined, null, 0, -1, Number.NaN, Infinity, 1.5])('sin dato válido (%j) no hay indicador', (valor) => {
    expect(indicadorNotificaciones(valor as number | null | undefined)).toBeNull();
  });

  it('con pendientes muestra el número, con tope 9+', () => {
    expect(indicadorNotificaciones(1)).toBe('1');
    expect(indicadorNotificaciones(9)).toBe('9');
    expect(indicadorNotificaciones(10)).toBe('9+');
    expect(indicadorNotificaciones(120)).toBe('9+');
  });
});
