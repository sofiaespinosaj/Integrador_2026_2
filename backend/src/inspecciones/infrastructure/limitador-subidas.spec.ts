import { LimitadorSubidas } from './limitador-subidas.js';

// HU13 · T16 · RF-55. Límite de subidas POR USUARIO (no por IP), en memoria, con ventana deslizante y reloj inyectable.
const VENTANA = 60_000;
function crear(max = 20) {
  let t = 1_000_000;
  const limitador = new LimitadorSubidas(max, VENTANA, () => t);
  return {
    limitador,
    avanzar: (ms: number) => {
      t += ms;
    },
    ahora: () => t,
  };
}

describe('LimitadorSubidas', () => {
  it('por defecto: 20 subidas por minuto', () => {
    const limitador = new LimitadorSubidas();
    for (let i = 0; i < 20; i += 1) expect(limitador.intentar('u1')).toEqual({ permitido: true });
    expect(limitador.intentar('u1').permitido).toBe(false);
  });

  it('deja pasar las primeras 20 y rechaza la 21 con una espera mayor que cero', () => {
    const { limitador } = crear();
    for (let i = 0; i < 20; i += 1) expect(limitador.intentar('u1')).toEqual({ permitido: true });
    const r = limitador.intentar('u1');
    expect(r.permitido).toBe(false);
    if (!r.permitido) {
      expect(r.esperaSegundos).toBeGreaterThan(0);
      expect(r.esperaSegundos).toBeLessThanOrEqual(60);
      expect(Number.isInteger(r.esperaSegundos)).toBe(true);
    }
  });

  it('dos usuarios no se afectan entre sí', () => {
    const { limitador } = crear(3);
    for (let i = 0; i < 3; i += 1) limitador.intentar('u1');
    expect(limitador.intentar('u1').permitido).toBe(false);
    expect(limitador.intentar('u2')).toEqual({ permitido: true });
    expect(limitador.intentar('u2')).toEqual({ permitido: true });
  });

  it('la ventana se desliza: la espera es lo que falta para que expire la subida más antigua', () => {
    const { limitador, avanzar } = crear(3);
    limitador.intentar('u1'); // t0
    avanzar(10_000);
    limitador.intentar('u1'); // t0 + 10 s
    avanzar(10_000);
    limitador.intentar('u1'); // t0 + 20 s
    avanzar(5_000); // t0 + 25 s
    const r = limitador.intentar('u1');
    expect(r).toEqual({ permitido: false, esperaSegundos: 35 }); // la más antigua vence en t0 + 60 s
  });

  it('borde exacto: a los 60 s justos la subida más antigua ya salió de la ventana; un milisegundo antes todavía cuenta', () => {
    const { limitador, avanzar } = crear(1);
    expect(limitador.intentar('u1')).toEqual({ permitido: true });
    avanzar(VENTANA - 1);
    expect(limitador.intentar('u1')).toEqual({ permitido: false, esperaSegundos: 1 });
    avanzar(1);
    expect(limitador.intentar('u1')).toEqual({ permitido: true });
  });

  it('los intentos rechazados NO cuentan ni alargan la espera', () => {
    const { limitador, avanzar } = crear(2);
    limitador.intentar('u1'); // t0
    avanzar(1_000);
    limitador.intentar('u1'); // t0 + 1 s
    for (let i = 0; i < 10; i += 1) expect(limitador.intentar('u1').permitido).toBe(false);
    avanzar(VENTANA - 1_000); // t0 + 60 s: sale la primera, no la segunda
    expect(limitador.intentar('u1')).toEqual({ permitido: true });
    expect(limitador.intentar('u1').permitido).toBe(false); // la de t0 + 1 s sigue dentro
  });

  it('pasado el minuto completo se recupera el cupo entero', () => {
    const { limitador, avanzar } = crear(5);
    for (let i = 0; i < 5; i += 1) limitador.intentar('u1');
    avanzar(VENTANA);
    for (let i = 0; i < 5; i += 1) expect(limitador.intentar('u1')).toEqual({ permitido: true });
  });

  it('limpia los usuarios vencidos: la memoria no crece sin límite', () => {
    const { limitador, avanzar } = crear();
    for (const u of ['a', 'b', 'c', 'd']) limitador.intentar(u);
    expect(limitador.usuariosSeguidos()).toBe(4);
    avanzar(VENTANA + 1);
    limitador.intentar('e');
    expect(limitador.usuariosSeguidos()).toBe(1);
  });

  it('un reloj que retrocede no rompe nada', () => {
    const { limitador, avanzar } = crear(2);
    limitador.intentar('u1');
    avanzar(-5_000);
    expect(() => limitador.intentar('u1')).not.toThrow();
  });

  it.each([
    [0, VENTANA],
    [-1, VENTANA],
    [2.5, VENTANA],
    [Number.NaN, VENTANA],
    [5, 0],
    [5, -1],
    [5, Number.NaN],
  ])('rechaza una configuración no válida (máximo %s, ventana %s)', (max, ventana) => {
    expect(() => new LimitadorSubidas(max, ventana)).toThrow();
  });

  it('rechaza un identificador de usuario vacío (nunca se agrupan anónimos en un mismo cupo)', () => {
    const { limitador } = crear();
    expect(() => limitador.intentar('')).toThrow();
  });
});
