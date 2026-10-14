import { describe, expect, it } from 'vitest';
import {
  CODIGO_POLITICA_PENDIENTE,
  CODIGO_VERSION_NO_VIGENTE,
  ENLACE_POLITICA,
  esPoliticaPendiente,
  esVersionNoVigente,
  ETIQUETA_CASILLA,
  mensajeVersionNueva,
  puedeSolicitarPolitica,
  SLUG_POLITICA_SERVICIO,
  TEXTO_CANCELACION,
  textoAceptada,
  type EstadoPolitica,
} from './politica-servicio';

const errorHttp = (status: number, code?: unknown) => ({ response: { status, data: code === undefined ? {} : { code } } });

describe('textos y constantes', () => {
  it('la línea de cancelación describe la regla de la HU29', () => {
    expect(TEXTO_CANCELACION).toBe('Puedes cancelar sin cargo con 2 horas o más de anticipación. Si faltan menos de 2 horas y ya hay un conductor asignado, se cobra una tarifa de desplazamiento.');
  });

  it('la etiqueta, el enlace y el slug del documento', () => {
    expect(ETIQUETA_CASILLA).toBe('Acepto la política de servicio y cancelación');
    expect(ENLACE_POLITICA).toBe('Leer la política completa');
    expect(SLUG_POLITICA_SERVICIO).toBe('politica-servicio-cancelacion');
  });

  it('los códigos coinciden con los del backend', () => {
    expect(CODIGO_POLITICA_PENDIENTE).toBe('POLITICA_SERVICIO_PENDIENTE');
    expect(CODIGO_VERSION_NO_VIGENTE).toBe('VERSION_NO_VIGENTE');
  });

  it('la línea de cancelación no lleva cifras en pesos ni ningún número aparte de las 2 horas', () => {
    expect(TEXTO_CANCELACION).not.toMatch(/\$/);
    expect(TEXTO_CANCELACION.match(/\d+/g)).toEqual(['2', '2']);
    expect(TEXTO_CANCELACION).toMatch(/conductor asignado/);
    expect(TEXTO_CANCELACION).toMatch(/tarifa de desplazamiento/);
  });
});

describe('esPoliticaPendiente', () => {
  it('403 con el código de política pendiente → sí', () => {
    expect(esPoliticaPendiente(errorHttp(403, 'POLITICA_SERVICIO_PENDIENTE'))).toBe(true);
  });

  it.each([
    ['403 sin código (rol, identidad, políticas generales…)', errorHttp(403)],
    ['403 con otro código', errorHttp(403, 'OTRO')],
    ['el código con otro estado', errorHttp(409, 'POLITICA_SERVICIO_PENDIENTE')],
    ['409 de versión no vigente', errorHttp(409, 'VERSION_NO_VIGENTE')],
    ['401', errorHttp(401)],
    ['500', errorHttp(500)],
    ['código que no es texto', errorHttp(403, 42)],
    ['sin respuesta (sin red)', { message: 'Network Error' }],
    ['null', null],
    ['undefined', undefined],
    ['un texto', 'POLITICA_SERVICIO_PENDIENTE'],
  ])('%s → no', (_caso, error) => {
    expect(esPoliticaPendiente(error)).toBe(false);
  });
});

describe('esVersionNoVigente', () => {
  it('409 con el código de versión no vigente → sí', () => {
    expect(esVersionNoVigente(errorHttp(409, 'VERSION_NO_VIGENTE'))).toBe(true);
  });

  it.each([
    ['409 sin código (por ejemplo, el límite de activas)', errorHttp(409)],
    ['el código con otro estado', errorHttp(403, 'VERSION_NO_VIGENTE')],
    ['403 de política pendiente', errorHttp(403, 'POLITICA_SERVICIO_PENDIENTE')],
    ['sin respuesta (sin red)', { message: 'timeout' }],
    ['null', null],
  ])('%s → no', (_caso, error) => {
    expect(esVersionNoVigente(error)).toBe(false);
  });
});

describe('puedeSolicitarPolitica', () => {
  const sinAceptar: EstadoPolitica = { aceptada: false, versionVigente: '1.0', aceptadoAt: null };
  const aceptada: EstadoPolitica = { aceptada: true, versionVigente: '1.0', aceptadoAt: '2026-10-05T15:04:05.000Z' };

  it.each([
    // fase, estado, marcada, esperado
    ['listo', sinAceptar, false, false],
    ['listo', sinAceptar, true, true],
    ['listo', aceptada, false, true],
    ['listo', aceptada, true, true],
    ['cargando', sinAceptar, true, false],
    ['cargando', aceptada, true, false],
    ['cargando', null, true, false],
    ['error', aceptada, true, false],
    ['error', null, false, false],
    ['listo', null, true, false],
  ] as const)('fase %s, estado %j, casilla %s → %s', (fase, estado, marcada, esperado) => {
    expect(puedeSolicitarPolitica(fase, estado, marcada)).toBe(esperado);
  });
});

describe('mensajeVersionNueva', () => {
  it('nombra la versión y pide leerla y aceptarla', () => {
    expect(mensajeVersionNueva('1.1')).toBe('La política de servicio se actualizó (versión 1.1). Léela y acéptala para continuar');
  });

  it('nunca muestra «undefined» ni «NaN»', () => {
    expect(mensajeVersionNueva('1.1-prueba')).not.toMatch(/undefined|NaN/);
  });
});

describe('textoAceptada', () => {
  it('versión y fecha legible, en hora de Colombia', () => {
    expect(textoAceptada('1.0', '2026-10-05T15:04:05.000Z')).toBe('Aceptaste la política de servicio v1.0 el 5 de octubre de 2026');
  });

  it('con el formato de fecha que entrega la base (+00:00 y microsegundos)', () => {
    expect(textoAceptada('1.0', '2026-10-05T01:24:32.250579+00:00')).toBe(
      'Aceptaste la política de servicio v1.0 el 4 de octubre de 2026',
    );
  });

  it.each([null, '', 'no es fecha', 'undefined'])('sin fecha usable (%j) queda solo la versión', (fecha) => {
    expect(textoAceptada('1.0', fecha)).toBe('Aceptaste la política de servicio v1.0');
  });

  it('nunca muestra «NaN» ni «undefined»', () => {
    for (const fecha of [null, 'x', '2026-10-05T15:04:05.000Z']) {
      expect(textoAceptada('1.0', fecha)).not.toMatch(/NaN|undefined/);
    }
  });
});
