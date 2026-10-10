import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { codigoHttp, cotizacionDeError, estadoHttp } from './errores-http';

const conRespuesta = (status: number) =>
  new AxiosError('falló', 'ERR_BAD_REQUEST', undefined, undefined, { status, data: {} } as AxiosResponse);

describe('estadoHttp', () => {
  it.each([401, 404, 409, 500])('devuelve el código %s de la respuesta', (status) => {
    expect(estadoHttp(conRespuesta(status))).toBe(status);
  });

  it('sin respuesta (sin conexión o tiempo agotado) → null', () => {
    expect(estadoHttp(new AxiosError('Network Error', 'ERR_NETWORK'))).toBeNull();
  });

  it('un error que no viene de axios → null', () => {
    expect(estadoHttp(new Error('x'))).toBeNull();
    expect(estadoHttp(undefined)).toBeNull();
    expect(estadoHttp({ response: { status: 404 } })).toBeNull();
  });
});

const conCuerpo = (status: number, data: unknown) =>
  new AxiosError('falló', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse);

describe('codigoHttp', () => {
  it('devuelve el `code` del cuerpo', () => {
    expect(codigoHttp(conCuerpo(409, { message: 'x', code: 'CANCELACION_CAMBIO' }))).toBe('CANCELACION_CAMBIO');
  });
  it.each([conCuerpo(409, {}), conCuerpo(409, { code: 5 }), conCuerpo(409, null), conCuerpo(409, 'texto'), new Error('x'), undefined])(
    'sin `code` de texto → null',
    (error) => {
      expect(codigoHttp(error)).toBeNull();
    },
  );
});

describe('cotizacionDeError', () => {
  const cotizacion = {
    estadoPermiteCancelar: true,
    aplicaCobro: true,
    monto: null,
    minutosRestantes: 60,
    horaVencida: false,
    limiteSinCobro: '2026-10-12T20:45:00.000Z',
    conductorAsignado: true,
    ahora: '2026-10-12T19:45:00.000Z',
  };
  it('devuelve la cotización del cuerpo si es válida', () => {
    expect(cotizacionDeError(conCuerpo(409, { code: 'CANCELACION_CAMBIO', cotizacion }))).toEqual(cotizacion);
  });
  it.each([{}, { cotizacion: null }, { cotizacion: 'x' }, { cotizacion: { aplicaCobro: true } }])('cuerpo %j → null', (data) => {
    expect(cotizacionDeError(conCuerpo(409, data))).toBeNull();
  });
  it('un error que no es de axios → null', () => {
    expect(cotizacionDeError(new Error('x'))).toBeNull();
  });
});
