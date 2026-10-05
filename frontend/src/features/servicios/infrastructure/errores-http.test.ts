import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { estadoHttp } from './errores-http';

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
