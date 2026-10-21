import { HttpException } from '@nestjs/common';
import { ERRORES_INSPECCION, ErrorInspeccion, traducirErrorBase } from './errores-inspeccion.js';

// HU18 · T15 · sección 15 de requirements, design §3 y §5.5. Los errores de la inspección FINAL y la traducción de los SQLSTATE H18xx de
// las funciones hu18_* y los triggers de la migración A. Nunca un 500 ni el texto crudo de la base.
const cuerpo = (e: HttpException) => e.getResponse() as { message: string; code: string } & Record<string, unknown>;
const base = (code: string, message = 'texto crudo de la base', hint?: string) => ({ code, message, details: 'detalle crudo', hint });

describe('ErrorInspeccion · códigos de la inspección final', () => {
  it.each([
    ['ESTADO_SERVICIO_INVALIDO_FINAL', 409, 'La inspección final solo se puede hacer cuando el servicio está en camino de regreso'],
    ['MOTIVO_NO_VALIDO', 400, 'El motivo no es válido'],
    ['EXCEPCION_NO_PERMITIDA', 409, 'Este ángulo no admite excepción (no se exige o ya tiene una foto confirmada)'],
    ['EXCEPCION_YA_REGISTRADA', 409, 'Ya hay una excepción para este ángulo. Retírala antes de registrar otra'],
    ['TOPE_EXCEPCIONES', 409, 'Llegaste al máximo de excepciones. Toma las fotos que faltan o avisa a administración'],
    ['FALTAN_ANGULOS', 409, 'Faltan ángulos por fotografiar o justificar'],
  ] as const)('%s → HTTP %i con su mensaje en español', (code, estado, mensaje) => {
    const e = new ErrorInspeccion(code);
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(estado);
    expect(cuerpo(e)).toEqual({ message: mensaje, code });
  });

  it('el mensaje de la final no dice «inspección inicial» y el de la inicial no cambió', () => {
    expect(ERRORES_INSPECCION.ESTADO_SERVICIO_INVALIDO_FINAL.mensaje).not.toMatch(/inicial/i);
    expect(ERRORES_INSPECCION.ESTADO_SERVICIO_INVALIDO.mensaje).toBe('La inspección solo se puede hacer cuando el servicio está en inspección inicial');
  });

  it('los datos extra (el tope, los ángulos que faltan) viajan en el cuerpo pero no pueden pisar el mensaje ni el código', () => {
    const tope = cuerpo(new ErrorInspeccion('TOPE_EXCEPCIONES', { max: 3 }));
    expect(tope).toMatchObject({ code: 'TOPE_EXCEPCIONES', max: 3 });
    const faltan = cuerpo(new ErrorInspeccion('FALTAN_ANGULOS', { faltan: ['frontal'], message: 'otro', code: 'X' }));
    expect(faltan.faltan).toEqual(['frontal']);
    expect(faltan.code).toBe('FALTAN_ANGULOS');
    expect(faltan.message).toBe('Faltan ángulos por fotografiar o justificar');
  });
});

describe('traducirErrorBase · SQLSTATE de las funciones hu18_* y de los triggers de la migración A', () => {
  const code = (e: unknown) => (traducirErrorBase(e).getResponse() as { code: string }).code;

  it.each([
    ['H1802', 'INSPECCION_CERRADA'],
    ['H1809', 'INSPECCION_CERRADA'],
    ['H1803', 'EXCEPCION_NO_PERMITIDA'],
    ['H1804', 'EXCEPCION_NO_PERMITIDA'],
    ['H1806', 'NO_ENCONTRADO'],
    ['H1807', 'MOTIVO_NO_VALIDO'],
    ['H1808', 'EXCEPCION_YA_REGISTRADA'],
    ['H1810', 'NO_DISPONIBLE'],
  ])('%s → %s', (sqlstate, esperado) => {
    expect(code(base(sqlstate))).toBe(esperado);
  });

  it('H1805 → TOPE_EXCEPCIONES y devuelve el tope que informa la base en `hint`', () => {
    const e = traducirErrorBase(base('H1805', 'tope_excepciones', '3'));
    expect(e.getStatus()).toBe(409);
    expect(cuerpo(e)).toMatchObject({ code: 'TOPE_EXCEPCIONES', max: 3 });
  });

  it('H1805 sin hint o con un hint que no es un número no inventa el tope', () => {
    for (const hint of [undefined, '', 'abc', '-1', 'NaN']) {
      expect('max' in cuerpo(traducirErrorBase(base('H1805', 'x', hint)))).toBe(false);
    }
  });

  it('un CHECK violado en el motivo (23514) es MOTIVO_NO_VALIDO; cualquier otro CHECK es un 503 genérico', () => {
    expect(code(base('23514', 'new row violates check constraint "inspeccion_excepciones_motivo_check"'))).toBe('MOTIVO_NO_VALIDO');
    expect(code(base('23514', 'new row violates check constraint "inspeccion_excepciones_estado_check"'))).toBe('NO_DISPONIBLE');
  });

  it('un 23505 de la excepción activa duplicada es EXCEPCION_YA_REGISTRADA', () => {
    expect(code(base('23505', 'duplicate key value violates unique constraint "inspeccion_excepciones_activa_uq"'))).toBe('EXCEPCION_YA_REGISTRADA');
  });

  it('nunca devuelve el texto crudo de la base', () => {
    for (const sqlstate of ['H1802', 'H1803', 'H1805', 'H1806', 'H1807', 'H1808', 'H1809', 'H1810', '23514']) {
      expect(JSON.stringify(traducirErrorBase(base(sqlstate, 'texto crudo de la base')).getResponse())).not.toMatch(/crudo/);
    }
  });

  it('los códigos de HU13 siguen igual', () => {
    expect(code(base('H1301'))).toBe('INSPECCION_CERRADA');
    expect(code(base('H1302'))).toBe('DEMASIADOS_INTENTOS');
    expect(code(base('H1303'))).toBe('CLAVE_TOMA_NO_VALIDA');
    expect(code(base('P0002'))).toBe('NO_ENCONTRADO');
    expect(code(base('XX999'))).toBe('NO_DISPONIBLE');
  });
});
