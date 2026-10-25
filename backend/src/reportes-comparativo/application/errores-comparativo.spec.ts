import { describe, expect, it } from 'vitest';
import { ERRORES_COMPARATIVO, ErrorComparativo, traducirErrorBase, type CodigoErrorComparativo } from './errores-comparativo.js';

const cuerpo = (e: ErrorComparativo) => e.getResponse() as Record<string, unknown>;

describe('HU19 · errores del reporte comparativo (§13 de requirements)', () => {
  it('cada código tiene su estado HTTP y un mensaje en español sin datos internos', () => {
    for (const [codigo, { estado, mensaje }] of Object.entries(ERRORES_COMPARATIVO)) {
      const e = new ErrorComparativo(codigo as CodigoErrorComparativo);
      expect(e.getStatus()).toBe(estado);
      expect(cuerpo(e)).toEqual({ message: mensaje, code: codigo });
      expect(mensaje).not.toMatch(/sql|postgres|H19|ES42|undefined|null|NaN/i);
    }
  });

  it('el extra no puede pisar el mensaje ni el código', () => {
    const e = new ErrorComparativo('QUEDAN_SIN_AUDITAR', { message: 'otro', code: 'otro', propuestas: 2 });
    expect(cuerpo(e)).toMatchObject({ code: 'QUEDAN_SIN_AUDITAR', message: ERRORES_COMPARATIVO.QUEDAN_SIN_AUDITAR.mensaje, propuestas: 2 });
  });

  it('usa la regla de acceso: ajeno o inexistente 404, rol equivocado 403, estado equivocado 409, datos 400', () => {
    expect(ERRORES_COMPARATIVO.NO_ENCONTRADO.estado).toBe(404);
    expect(ERRORES_COMPARATIVO.REPORTE_NO_ENCONTRADO.estado).toBe(404);
    expect(ERRORES_COMPARATIVO.PROHIBIDO.estado).toBe(403);
    for (const c of ['SIN_COMPARACION', 'REPORTE_GENERANDO', 'REPORTE_NO_ADMITE_CAMBIOS', 'QUEDAN_SIN_AUDITAR', 'REPORTE_NO_PENDIENTE', 'REPORTE_NO_VALIDADO'] as const) {
      expect(ERRORES_COMPARATIVO[c].estado).toBe(409);
    }
    for (const c of ['DATOS_INVALIDOS', 'DESACUERDO_SIN_COMENTARIO', 'MOTIVO_CORTO', 'ANGULO_NO_CORRESPONDE'] as const) expect(ERRORES_COMPARATIVO[c].estado).toBe(400);
    expect(ERRORES_COMPARATIVO.DEMASIADAS_PETICIONES.estado).toBe(429);
  });

  describe('traducirErrorBase (SQLSTATE → código)', () => {
    const casos: Array<[string, CodigoErrorComparativo]> = [
      ['H1901', 'REPORTE_NO_ADMITE_CAMBIOS'], ['H1902', 'REPORTE_NO_ADMITE_CAMBIOS'], ['H1903', 'REPORTE_NO_ADMITE_CAMBIOS'], ['H1904', 'REPORTE_NO_ADMITE_CAMBIOS'],
      ['H1905', 'QUEDAN_SIN_AUDITAR'], ['H1907', 'ESTADO_SERVICIO_INVALIDO'], ['H1908', 'REPORTE_NO_ENCONTRADO'], ['22P02', 'REPORTE_NO_ENCONTRADO'],
      ['H1909', 'ANGULO_NO_CORRESPONDE'], ['H1910', 'DECISION_YA_REGISTRADA'], ['ES426', 'REPORTE_NO_VALIDADO'], ['23514', 'DATOS_INVALIDOS'], ['23503', 'DATOS_INVALIDOS'],
    ];
    for (const [sqlstate, codigo] of casos) {
      it(`${sqlstate} → ${codigo}`, () => expect(traducirErrorBase({ code: sqlstate }).code).toBe(codigo));
    }

    it('H1906 distingue por el hint si faltó el comentario o el motivo es corto', () => {
      expect(traducirErrorBase({ code: 'H1906', hint: 'comentario' }).code).toBe('DESACUERDO_SIN_COMENTARIO');
      expect(traducirErrorBase({ code: 'H1906', hint: 'motivo' }).code).toBe('MOTIVO_CORTO');
      expect(traducirErrorBase({ code: 'H1906' }).code).toBe('MOTIVO_CORTO');
    });

    it('lo desconocido es un 503 genérico: nunca un 500 ni el texto crudo de la base', () => {
      for (const raro of [{ code: 'XX000', message: 'detalle con SQL y rutas' }, {}, null, undefined, 'texto', 42, { code: 5 }]) {
        const e = traducirErrorBase(raro);
        expect(e.code).toBe('NO_DISPONIBLE');
        expect(e.getStatus()).toBe(503);
        expect(JSON.stringify(cuerpo(e))).not.toMatch(/SQL|rutas|detalle/);
      }
    });

    it('un ErrorComparativo ya traducido pasa tal cual', () => {
      const e = new ErrorComparativo('PROHIBIDO');
      expect(traducirErrorBase(e)).toBe(e);
    });
  });

  describe('H1905 · el detalle de lo que falta', () => {
    it('lee el hint JSON y devuelve solo números y ángulos válidos', () => {
      const e = traducirErrorBase({ code: 'H1905', hint: JSON.stringify({ propuestas: 2, angulos_sin_marca: ['frontal', 'capo'] }) });
      expect(cuerpo(e)).toMatchObject({ code: 'QUEDAN_SIN_AUDITAR', propuestas: 2, angulosSinMarca: ['frontal', 'capo'] });
    });

    it('descarta lo que no es un ángulo y limita la lista', () => {
      const muchos = Array.from({ length: 50 }, (_, i) => `angulo_${'x'.repeat(i % 5 + 1)}`);
      const e = traducirErrorBase({ code: 'H1905', hint: JSON.stringify({ propuestas: 1, angulos_sin_marca: ['Frontal!', '<script>', 5, ...muchos] }) });
      const lista = cuerpo(e).angulosSinMarca as string[];
      expect(lista.length).toBeLessThanOrEqual(30);
      for (const a of lista) expect(a).toMatch(/^[a-z_]{1,50}$/);
    });

    it('un hint ilegible o con propuestas absurdas no rompe nada', () => {
      for (const hint of [undefined, '', 'no es json', '[]', 'null', JSON.stringify({ propuestas: -3, angulos_sin_marca: 'x' }), JSON.stringify({ propuestas: 1.5 })]) {
        const e = traducirErrorBase({ code: 'H1905', hint });
        expect(e.code).toBe('QUEDAN_SIN_AUDITAR');
        const c = cuerpo(e);
        if ('propuestas' in c) expect(Number.isInteger(c.propuestas) && (c.propuestas as number) >= 0).toBe(true);
      }
    });
  });
});
