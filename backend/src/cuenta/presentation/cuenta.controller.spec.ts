import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

// Regresión (HU13, 2026-10-14): HU34/35 agregaron los límites `simit_consultar` y `runt_consultar` y DELETE /cuenta no los
// saltaba, así que su tope real quedó en 5 aunque CUENTA_ELIMINAR_LIMITE valiera 100 (test:hu33 abortaba con 429). Esta prueba
// exige que DELETE /cuenta se salte TODOS los límites con nombre salvo `login`, que es el que lleva su tope propio.
describe('DELETE /cuenta solo cuenta contra el límite «login»', () => {
  const raiz = join(import.meta.dirname, '..', '..');
  const modulo = readFileSync(join(raiz, 'app.module.ts'), 'utf8');
  const controlador = readFileSync(join(import.meta.dirname, 'cuenta.controller.ts'), 'utf8');

  it('se salta cada límite con nombre de AppModule menos login', () => {
    const nombres = [...modulo.matchAll(/name: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(nombres).toContain('login');
    const skip = /@Delete\(\)[\s\S]*?@SkipThrottle\(\{([^}]*)\}\)/.exec(controlador);
    expect(skip).not.toBeNull();
    const saltados = [...skip![1].matchAll(/([a-z_]+):\s*true/g)].map((m) => m[1]);
    expect(saltados.sort()).toEqual(nombres.filter((n) => n !== 'login').sort());
  });
});
