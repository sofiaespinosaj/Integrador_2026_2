import { describe, expect, it, vi } from 'vitest';
import { ErrorInspeccionApp } from '../domain/errores';
import { ESPERAS_REINTENTO_MS, MAX_INTENTOS_SUBIDA, subirConReintento } from './subirConReintento';

// HU13 · T43 · RF-30, RF-46. Reintento de la subida: hasta 3 intentos con espera creciente, SOLO ante red caída, tiempo agotado y
// 5xx, y SIEMPRE con la misma claveToma (así el backend no duplica la toma). Los 4xx no se reintentan a ciegas.
const red = () => new ErrorInspeccionApp('Sin conexión', 'SIN_CONEXION', undefined, false);
const agotado = () => new ErrorInspeccionApp('Tardó', 'TIEMPO_AGOTADO', undefined, false);
const servidor = (status = 503) => new ErrorInspeccionApp('x', 'ALMACENAMIENTO_NO_DISPONIBLE', status, true);
const cliente = (status: number, code = 'FOTO_GIRADA') => new ErrorInspeccionApp('x', code, status, true);
const OK = { foto: { id: 'f1' }, nueva: true };

function armar(respuestas: unknown[]) {
  const subir = vi.fn(async (_clave: string) => {
    const siguiente = respuestas.shift();
    if (siguiente instanceof Error) throw siguiente;
    return siguiente as typeof OK;
  });
  const esperas: number[] = [];
  const esperar = vi.fn(async (ms: number) => void esperas.push(ms));
  return { subir, esperar, esperas };
}

describe('constantes', () => {
  it('3 intentos y esperas crecientes', () => {
    expect(MAX_INTENTOS_SUBIDA).toBe(3);
    expect(ESPERAS_REINTENTO_MS).toEqual([1000, 3000]);
  });
});

describe('subirConReintento', () => {
  it('éxito al primer intento: una llamada y ninguna espera', async () => {
    const { subir, esperar } = armar([OK]);
    expect(await subirConReintento({ subir, claveToma: 'k-1', esperar })).toEqual(OK);
    expect(subir).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
  });

  it('reintenta con la MISMA claveToma en cada intento', async () => {
    const { subir, esperar } = armar([red(), servidor(), OK]);
    await subirConReintento({ subir, claveToma: 'k-unica', esperar });
    expect(subir.mock.calls.map((c) => c[0])).toEqual(['k-unica', 'k-unica', 'k-unica']);
  });

  it('espera 1 s y luego 3 s entre intentos', async () => {
    const { subir, esperar, esperas } = armar([agotado(), red(), OK]);
    await subirConReintento({ subir, claveToma: 'k', esperar });
    expect(esperas).toEqual([1000, 3000]);
  });

  it('agotados los 3 intentos lanza el ÚLTIMO error, sin una cuarta llamada', async () => {
    const ultimo = servidor(502);
    const { subir, esperar } = armar([red(), red(), ultimo]);
    await expect(subirConReintento({ subir, claveToma: 'k', esperar })).rejects.toBe(ultimo);
    expect(subir).toHaveBeenCalledTimes(3);
    expect(esperar).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 403, 404, 409, 413, 415, 422, 429])('un %i no se reintenta: sube tal cual a la primera', async (status) => {
    const error = cliente(status);
    const { subir, esperar } = armar([error, OK]);
    await expect(subirConReintento({ subir, claveToma: 'k', esperar })).rejects.toBe(error);
    expect(subir).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
  });

  it('un 200 «repetida» tras un corte es un éxito normal (el servidor ya la tenía)', async () => {
    const { subir, esperar } = armar([red(), { foto: { id: 'f1' }, nueva: false }]);
    const r = await subirConReintento({ subir, claveToma: 'k', esperar });
    expect(r.nueva).toBe(false);
  });

  it('avisa cada intento fallido que se va a reintentar, con el número de intento', async () => {
    const { subir, esperar } = armar([red(), servidor(), OK]);
    const avisos: [number, string][] = [];
    await subirConReintento({ subir, claveToma: 'k', esperar, alReintentar: (n, e) => avisos.push([n, e.code]) });
    expect(avisos).toEqual([[1, 'SIN_CONEXION'], [2, 'ALMACENAMIENTO_NO_DISPONIBLE']]);
  });

  it('un error que no es ErrorInspeccionApp no se reintenta ni se traga', async () => {
    const raro = new TypeError('bug');
    const { subir, esperar } = armar([raro, OK]);
    await expect(subirConReintento({ subir, claveToma: 'k', esperar })).rejects.toBe(raro);
    expect(subir).toHaveBeenCalledTimes(1);
  });

  it('se puede cancelar: si ya no hay pantalla, no se reintenta más', async () => {
    const { subir, esperar } = armar([red(), OK]);
    let cancelado = false;
    const promesa = subirConReintento({
      subir,
      claveToma: 'k',
      esperar: async () => {
        cancelado = true;
      },
      cancelado: () => cancelado,
    });
    await expect(promesa).rejects.toThrow('Subida cancelada');
    expect(subir).toHaveBeenCalledTimes(1);
    void esperar;
  });
});
