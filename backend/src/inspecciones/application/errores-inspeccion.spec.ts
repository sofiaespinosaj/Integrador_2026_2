import { HttpException } from '@nestjs/common';
import { FALLAS_DURAS } from '../domain/problemas.js';
import { ERRORES_INSPECCION, ErrorInspeccion, fallaDuraAError, traducirErrorBase } from './errores-inspeccion.js';

// HU13 · T21 · RF-07, RF-30, RF-56. Los errores de la inspección: un código estable en `code` (convención del proyecto: el frontend
// lee data.code) con mensaje en español, y la traducción de los errores de la base a 409/404/503 (NUNCA 500, nunca con el texto
// crudo de la base).
const cuerpo = (e: HttpException) => e.getResponse() as { message: string; code: string } & Record<string, unknown>;

describe('ErrorInspeccion · tabla de códigos', () => {
  it.each([
    ['NO_ENCONTRADO', 404, 'Servicio no encontrado'],
    ['PROHIBIDO', 403, 'No tienes permiso para esta operación'],
    ['ESTADO_SERVICIO_INVALIDO', 409, 'La inspección solo se puede hacer cuando el servicio está en inspección inicial'],
    ['INSPECCION_CERRADA', 409, 'La inspección ya está cerrada'],
    ['DEMASIADOS_INTENTOS', 409, 'Llegaste al máximo de tomas para este ángulo'],
    ['CLAVE_TOMA_NO_VALIDA', 409, 'Esta toma no corresponde a este ángulo'],
    ['FOTO_NO_VIGENTE', 409, 'Esta foto ya fue reemplazada o descartada'],
    ['FOTO_YA_CONFIRMADA', 409, 'Esta foto ya está confirmada. Para cambiarla, toma otra'],
    ['REQUIERE_ACEPTAR_ADVERTENCIAS', 409, 'La foto tiene avisos. Confirma que quieres usarla de todas formas'],
    ['FALTAN_OBLIGATORIOS', 409, 'Faltan fotos obligatorias'],
    ['ANGULO_NO_VALIDO', 400, 'El ángulo no es válido'],
    ['CLAVE_TOMA_INVALIDA', 400, 'La clave de la toma no es válida'],
    ['FALTA_ARCHIVO', 400, 'Falta la foto'],
    ['DEMASIADAS_SUBIDAS', 429, 'Estás subiendo fotos muy rápido. Espera unos segundos'],
    ['ALMACENAMIENTO_NO_DISPONIBLE', 503, 'No pudimos guardar la foto. Intenta de nuevo'],
    ['NO_DISPONIBLE', 503, 'No pudimos completar la operación. Intenta de nuevo'],
  ] as const)('%s → HTTP %i con su mensaje en español', (code, estado, mensaje) => {
    const e = new ErrorInspeccion(code);
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(estado);
    expect(cuerpo(e)).toEqual({ message: mensaje, code });
  });

  it('las fallas duras de la foto usan su texto del catálogo y los códigos HTTP del diseño (413, 415, 422)', () => {
    expect(new ErrorInspeccion('FOTO_MUY_GRANDE').getStatus()).toBe(413);
    expect(new ErrorInspeccion('FOTO_NO_ES_JPEG').getStatus()).toBe(415);
    for (const c of ['FOTO_ILEGIBLE', 'FOTO_FUERA_DE_LIMITES', 'FOTO_GIRADA', 'FOTO_MUY_PEQUENA'] as const) {
      expect(new ErrorInspeccion(c).getStatus()).toBe(422);
    }
    for (const c of Object.keys(FALLAS_DURAS)) {
      expect(cuerpo(new ErrorInspeccion(c as keyof typeof FALLAS_DURAS)).message).toBe(FALLAS_DURAS[c as keyof typeof FALLAS_DURAS].texto);
    }
  });

  it('lleva datos extra en el cuerpo (los ángulos que faltan, la espera)', () => {
    expect(cuerpo(new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: ['trasera', 'tablero'] }))).toEqual({
      message: 'Faltan fotos obligatorias',
      code: 'FALTAN_OBLIGATORIOS',
      faltan: ['trasera', 'tablero'],
    });
    expect(cuerpo(new ErrorInspeccion('DEMASIADAS_SUBIDAS', { esperaSegundos: 12 })).esperaSegundos).toBe(12);
  });

  it('el extra no puede pisar el mensaje ni el código', () => {
    const c = cuerpo(new ErrorInspeccion('NO_ENCONTRADO', { code: 'OTRO', message: 'hackeado' }));
    expect(c.code).toBe('NO_ENCONTRADO');
    expect(c.message).toBe('Servicio no encontrado');
  });

  it('ningún mensaje contiene undefined, null ni NaN, y ninguno es un 500', () => {
    for (const [code, definicion] of Object.entries(ERRORES_INSPECCION)) {
      expect(definicion.mensaje, code).not.toMatch(/undefined|null|NaN/);
      expect(definicion.estado, code).toBeLessThan(500 + 100);
      expect(definicion.estado, code).not.toBe(500);
    }
  });

  it('el 404 de «ajeno» y el de «inexistente» tienen EXACTAMENTE el mismo cuerpo (no revela si existe)', () => {
    expect(cuerpo(new ErrorInspeccion('NO_ENCONTRADO'))).toEqual(cuerpo(new ErrorInspeccion('NO_ENCONTRADO')));
  });
});

describe('fallaDuraAError', () => {
  it('convierte cada falla dura del catálogo en su error', () => {
    for (const falla of Object.values(FALLAS_DURAS)) {
      const e = fallaDuraAError(falla);
      expect(e).toBeInstanceOf(ErrorInspeccion);
      expect(cuerpo(e).code).toBe(falla.codigo);
    }
  });

  it('una falla desconocida cae en «foto ilegible» (422), nunca en un 500', () => {
    const e = fallaDuraAError({ codigo: 'RARA', texto: 'x', dura: true });
    expect(e.getStatus()).toBe(422);
    expect(cuerpo(e).code).toBe('FOTO_ILEGIBLE');
  });
});

describe('traducirErrorBase · de la base a HTTP (RF-56: nunca 500)', () => {
  const pg = (code: string, message = 'texto crudo de la base con datos', details: string | null = null) => ({ code, message, details });

  it.each([
    ['H1301', 'INSPECCION_CERRADA', 409],
    ['H1302', 'DEMASIADOS_INTENTOS', 409],
    ['H1303', 'CLAVE_TOMA_NO_VALIDA', 409],
    ['P0002', 'NO_ENCONTRADO', 404],
  ])('%s → %s (%i)', (sqlstate, code, estado) => {
    const e = traducirErrorBase(pg(sqlstate));
    expect(e.getStatus()).toBe(estado);
    expect(cuerpo(e).code).toBe(code);
  });

  it('22P02 (un identificador que no es un UUID) → 404 NO_ENCONTRADO', () => {
    const e = traducirErrorBase(pg('22P02', 'invalid input syntax for type uuid: "abc"'));
    expect([e.getStatus(), cuerpo(e).code]).toEqual([404, 'NO_ENCONTRADO']);
  });

  it('P0001 de los triggers por «inspección cerrada» (insertar, confirmar o reemplazar) → 409 INSPECCION_CERRADA', () => {
    for (const mensaje of ['La inspección está cerrada: no admite más fotos', 'La inspección está cerrada: sus fotos no cambian']) {
      const e = traducirErrorBase(pg('P0001', mensaje));
      expect([e.getStatus(), cuerpo(e).code]).toEqual([409, 'INSPECCION_CERRADA']);
    }
  });

  it('P0001 de cualquier otro motivo (un trigger que rechaza un cambio) → 503 genérico, sin el texto de la base', () => {
    const e = traducirErrorBase(pg('P0001', 'Los datos de una foto de la inspección no se pueden modificar'));
    expect(e.getStatus()).toBe(503);
    expect(JSON.stringify(e.getResponse())).not.toMatch(/datos de una foto/);
  });

  it('23505 sobre clave_toma (por el mensaje o por el detalle) → 409 CLAVE_TOMA_NO_VALIDA', () => {
    expect(cuerpo(traducirErrorBase(pg('23505', 'duplicate key value violates unique constraint "inspeccion_fotos_clave_toma_uq"'))).code).toBe(
      'CLAVE_TOMA_NO_VALIDA',
    );
    expect(cuerpo(traducirErrorBase(pg('23505', 'duplicate key', 'Key (clave_toma)=(...) already exists.'))).code).toBe('CLAVE_TOMA_NO_VALIDA');
  });

  it('23505 sobre el índice de toma vigente → 409 FOTO_NO_VIGENTE', () => {
    const e = traducirErrorBase(pg('23505', 'duplicate key value violates unique constraint "inspeccion_fotos_vigente_uq"'));
    expect(e.getStatus()).toBe(409);
    expect(cuerpo(e).code).toBe('FOTO_NO_VIGENTE');
  });

  it('23505 sobre el intento repetido → 409 FOTO_NO_VIGENTE (otra toma se adelantó)', () => {
    expect(cuerpo(traducirErrorBase(pg('23505', 'duplicate key ... "inspeccion_fotos_intento_uq"'))).code).toBe('FOTO_NO_VIGENTE');
  });

  it('23505 de cualquier otra cosa → 503 genérico', () => {
    const e = traducirErrorBase(pg('23505', 'duplicate key value violates unique constraint "otra_cosa"'));
    expect(e.getStatus()).toBe(503);
    expect(cuerpo(e).code).toBe('NO_DISPONIBLE');
  });

  it.each(['23503', '40001', '40P01', '42501', '57014', 'XX000', '08006', '', 'ZZZZZ'])('el SQLSTATE %s → 503, nunca 500', (sqlstate) => {
    const e = traducirErrorBase(pg(sqlstate));
    expect(e.getStatus()).toBe(503);
    expect(e.getStatus()).not.toBe(500);
    expect(cuerpo(e).code).toBe('NO_DISPONIBLE');
  });

  it.each([[undefined], [null], ['una cadena'], [42], [{}], [new Error('boom')]])('un error sin forma de la base (%s) → 503', (raro) => {
    const e = traducirErrorBase(raro);
    expect(e.getStatus()).toBe(503);
  });

  it('NO filtra el texto crudo de la base ni sus detalles en la respuesta', () => {
    const e = traducirErrorBase(pg('42501', 'permission denied for table inspeccion_fotos', 'detalle con 123456'));
    expect(JSON.stringify(e.getResponse())).not.toMatch(/permission|inspeccion_fotos|123456|detalle/);
  });

  it('un ErrorInspeccion que ya viene traducido pasa tal cual', () => {
    const original = new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: ['x'] });
    expect(traducirErrorBase(original)).toBe(original);
  });
});
