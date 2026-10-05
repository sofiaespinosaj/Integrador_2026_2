import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Location from 'expo-location';
import {
  aErrorUbicacion,
  conTiempoMaximo,
  ErrorUbicacion,
  MENSAJES_UBICACION,
  pedirUbicacionUnaVez,
  TIEMPO_MAXIMO_MS,
} from './ubicacion';

vi.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: vi.fn(),
  hasServicesEnabledAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  // Si el código llegara a usar alguna de estas, las pruebas lo detectan.
  watchPositionAsync: vi.fn(),
  startLocationUpdatesAsync: vi.fn(),
  requestBackgroundPermissionsAsync: vi.fn(),
  geocodeAsync: vi.fn(),
  reverseGeocodeAsync: vi.fn(),
}));

const L = vi.mocked(Location);

const concedido = () => L.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true } as never);
const posicion = (latitude: number, longitude: number) =>
  L.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude, longitude } } as never);

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as ErrorUbicacion;
  }
  throw new Error('Se esperaba un error');
};

describe('pedirUbicacionUnaVez', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    L.hasServicesEnabledAsync.mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  it('con permiso y GPS devuelve las coordenadas con una sola lectura, con precisión equilibrada', async () => {
    concedido();
    posicion(5.0703, -75.5138);
    expect(await pedirUbicacionUnaVez()).toEqual({ latitud: 5.0703, longitud: -75.5138 });
    expect(L.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(L.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
    expect(L.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 3 });
  });

  it('nunca sigue la ubicación, ni usa segundo plano ni geocodificación', async () => {
    concedido();
    posicion(5.07, -75.51);
    await pedirUbicacionUnaVez();
    for (const prohibida of [
      L.watchPositionAsync,
      L.startLocationUpdatesAsync,
      L.requestBackgroundPermissionsAsync,
      L.geocodeAsync,
      L.reverseGeocodeAsync,
    ]) {
      expect(prohibida).not.toHaveBeenCalled();
    }
  });

  it('permiso negado (se puede volver a preguntar) → permiso_negado', async () => {
    L.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: true } as never);
    const e = await fallo(pedirUbicacionUnaVez());
    expect(e).toBeInstanceOf(ErrorUbicacion);
    expect(e.codigo).toBe('permiso_negado');
    expect(e.message).toBe(MENSAJES_UBICACION.permiso_negado);
    expect(L.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('permiso negado para siempre (ya no se puede preguntar) → no_puede_preguntar', async () => {
    L.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false } as never);
    const e = await fallo(pedirUbicacionUnaVez());
    expect(e.codigo).toBe('no_puede_preguntar');
    expect(e.message).toContain('ajustes del teléfono');
  });

  it('GPS apagado → gps_apagado, sin pedir la posición', async () => {
    concedido();
    L.hasServicesEnabledAsync.mockResolvedValue(false);
    const e = await fallo(pedirUbicacionUnaVez());
    expect(e.codigo).toBe('gps_apagado');
    expect(L.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('si la lectura no responde en 15 s → tiempo_agotado', async () => {
    vi.useFakeTimers();
    concedido();
    L.getCurrentPositionAsync.mockReturnValue(new Promise(() => undefined) as never);
    const resultado = fallo(pedirUbicacionUnaVez());
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_MS + 1);
    const e = await resultado;
    expect(e.codigo).toBe('tiempo_agotado');
    expect(TIEMPO_MAXIMO_MS).toBe(15_000);
  });

  it.each([
    ['E_LOCATION_SERVICES_DISABLED', 'gps_apagado'],
    ['E_LOCATION_TIMEOUT', 'tiempo_agotado'],
    // Android (Kotlin): códigos derivados del nombre de la clase de la excepción.
    ['ERR_LOCATION_SETTINGS_UNSATISFIED', 'gps_apagado'],
    ['ERR_LOCATION_UNAVAILABLE', 'gps_apagado'],
    ['ERR_CURRENT_LOCATION_IS_UNAVAILABLE', 'gps_apagado'],
    ['ERR_LOCATION_UNAUTHORIZED', 'permiso_negado'],
    ['E_LOCATION_UNAUTHORIZED', 'permiso_negado'],
    ['ERR_LOCATION_UNKNOWN', 'desconocido'],
    ['ERR_LOCATION_REQUEST_CANCELLED', 'desconocido'],
    ['E_OTRO', 'desconocido'],
  ])('un error de expo-location (%s) → %s', async (code, esperado) => {
    concedido();
    L.getCurrentPositionAsync.mockRejectedValue(Object.assign(new Error('x'), { code }));
    expect((await fallo(pedirUbicacionUnaVez())).codigo).toBe(esperado);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('coordenadas no finitas (%s) → desconocido, nunca «NaN»', async (valor) => {
    concedido();
    posicion(valor, -75.5);
    const e = await fallo(pedirUbicacionUnaVez());
    expect(e.codigo).toBe('desconocido');
    expect(e.message).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('los errores y mensajes nunca llevan las coordenadas', async () => {
    concedido();
    L.getCurrentPositionAsync.mockRejectedValue(new Error('falló en 5.0703,-75.5138'));
    const e = await fallo(pedirUbicacionUnaVez());
    expect(e.message).not.toContain('5.0703');
    expect(e.message).not.toContain('75.5138');
  });

  it('todos los mensajes están en español y no vacíos', () => {
    for (const mensaje of Object.values(MENSAJES_UBICACION)) {
      expect(mensaje.length).toBeGreaterThan(10);
      expect(mensaje).not.toMatch(/location|permission|denied/i);
    }
  });
});

describe('conTiempoMaximo', () => {
  afterEach(() => vi.useRealTimers());

  it('devuelve el valor y no deja temporizadores pendientes', async () => {
    vi.useFakeTimers();
    await expect(conTiempoMaximo(Promise.resolve(7), 1000)).resolves.toBe(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si la promesa falla, propaga su error y limpia el temporizador', async () => {
    vi.useFakeTimers();
    const e = new Error('boom');
    await expect(conTiempoMaximo(Promise.reject(e), 1000)).rejects.toBe(e);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('aErrorUbicacion', () => {
  it('conserva un ErrorUbicacion y convierte lo demás en «desconocido»', () => {
    const propio = new ErrorUbicacion('gps_apagado');
    expect(aErrorUbicacion(propio)).toBe(propio);
    expect(aErrorUbicacion(new Error('x')).codigo).toBe('desconocido');
    expect(aErrorUbicacion(undefined).codigo).toBe('desconocido');
    expect(aErrorUbicacion(null).codigo).toBe('desconocido');
  });
});
