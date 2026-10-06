import { limiteEliminar } from './cuenta.controller.js';

describe('limiteEliminar (límite de intentos de DELETE /cuenta)', () => {
  it('por omisión son 5 intentos', () => {
    expect(limiteEliminar({})).toBe(5);
  });

  it('CUENTA_ELIMINAR_LIMITE lo sube (solo para un backend de prueba)', () => {
    expect(limiteEliminar({ CUENTA_ELIMINAR_LIMITE: '100' })).toBe(100);
  });

  it.each(['0', '-3', '1.5', 'abc', ''])('un valor inválido («%s») vuelve al límite normal de 5', (valor) => {
    expect(limiteEliminar({ CUENTA_ELIMINAR_LIMITE: valor })).toBe(5);
  });
});
