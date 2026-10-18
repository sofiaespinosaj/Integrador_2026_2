import { ErrorReporte } from '../application/errores-reporte.js';
import { LIMITES_PETICIONES, LimitadorReportes } from './limitador-reportes.js';

// HU15 · T16a · RH15-60. Límite de peticiones POR USUARIO (no por IP: varios conductores comparten IP móvil), en memoria, sin @Throttle con nombre
// (así `DELETE /cuenta` y `cuenta.controller.ts` no se tocan). Tres cubos independientes: lecturas, escrituras y URL de fotos.
class Reloj {
  ms = 1_000_000;
  ahora = () => this.ms;
}
const espera = (limitador: LimitadorReportes, usuario: string, tipo: 'lectura' | 'escritura' | 'fotos') => {
  try {
    limitador.exigir(usuario, tipo);
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorReporte);
    return e as ErrorReporte;
  }
  return null;
};

describe('límites por defecto', () => {
  it('lecturas 60, escrituras 20 y URL de fotos 120 por minuto', () => {
    expect(LIMITES_PETICIONES).toEqual({ lectura: 60, escritura: 20, fotos: 120 });
  });
});

describe('LimitadorReportes', () => {
  it('deja pasar hasta el máximo del cubo y la siguiente es DEMASIADAS_PETICIONES (429) con cuántos segundos esperar', () => {
    const reloj = new Reloj();
    const l = new LimitadorReportes({ lectura: 60, escritura: 3, fotos: 120 }, reloj.ahora);
    for (let i = 0; i < 3; i++) expect(espera(l, 'u1', 'escritura')).toBeNull();
    const e = espera(l, 'u1', 'escritura');
    expect(e?.code).toBe('DEMASIADAS_PETICIONES');
    expect(e?.getStatus()).toBe(429);
    expect(e?.getResponse()).toMatchObject({ esperaSegundos: 60 });
  });

  it('la espera se acorta con el tiempo y al salir de la ventana vuelve a dejar pasar', () => {
    const reloj = new Reloj();
    const l = new LimitadorReportes({ lectura: 60, escritura: 1, fotos: 120 }, reloj.ahora);
    expect(espera(l, 'u1', 'escritura')).toBeNull();
    reloj.ms += 20_000;
    expect(espera(l, 'u1', 'escritura')?.getResponse()).toMatchObject({ esperaSegundos: 40 });
    reloj.ms += 40_000;
    expect(espera(l, 'u1', 'escritura')).toBeNull();
  });

  it('los intentos rechazados NO cuentan: insistir no alarga la espera', () => {
    const reloj = new Reloj();
    const l = new LimitadorReportes({ lectura: 60, escritura: 1, fotos: 120 }, reloj.ahora);
    espera(l, 'u1', 'escritura');
    for (let i = 0; i < 10; i++) espera(l, 'u1', 'escritura');
    reloj.ms += 60_000;
    expect(espera(l, 'u1', 'escritura')).toBeNull();
  });

  it('cada usuario tiene su propio cupo', () => {
    const l = new LimitadorReportes({ lectura: 60, escritura: 1, fotos: 120 }, new Reloj().ahora);
    expect(espera(l, 'u1', 'escritura')).toBeNull();
    expect(espera(l, 'u2', 'escritura')).toBeNull();
    expect(espera(l, 'u1', 'escritura')).not.toBeNull();
  });

  it('los tres cubos son independientes: agotar las escrituras no frena las lecturas ni las fotos', () => {
    const l = new LimitadorReportes({ lectura: 1, escritura: 1, fotos: 1 }, new Reloj().ahora);
    expect(espera(l, 'u1', 'escritura')).toBeNull();
    expect(espera(l, 'u1', 'escritura')).not.toBeNull();
    expect(espera(l, 'u1', 'lectura')).toBeNull();
    expect(espera(l, 'u1', 'fotos')).toBeNull();
    expect(espera(l, 'u1', 'lectura')).not.toBeNull();
  });

  it('un usuario vacío no tiene cupo propio: es PROHIBIDO (nunca comparte el de otro)', () => {
    const l = new LimitadorReportes();
    expect(espera(l, '', 'lectura')?.code).toBe('PROHIBIDO');
  });

  it('con los límites por defecto, una ráfaga normal del flujo (abrir el reporte y pedir las 13 fotos) no se bloquea', () => {
    const l = new LimitadorReportes(undefined, new Reloj().ahora);
    expect(espera(l, 'u1', 'lectura')).toBeNull();
    for (let i = 0; i < 13; i++) expect(espera(l, 'u1', 'fotos')).toBeNull();
  });

  it('el 429 no revela datos: el mensaje es el genérico', () => {
    const l = new LimitadorReportes({ lectura: 1, escritura: 1, fotos: 1 }, new Reloj().ahora);
    espera(l, 'u-secreto', 'lectura');
    const e = espera(l, 'u-secreto', 'lectura');
    expect(JSON.stringify(e?.getResponse())).not.toContain('u-secreto');
  });
});
