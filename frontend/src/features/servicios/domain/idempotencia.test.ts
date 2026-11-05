import { describe, expect, it, vi } from 'vitest';
import { debeReutilizarId, huellaSolicitud, idTrasError, resolverIdSolicitud, type IdSolicitud } from './idempotencia';
import type { DatosSolicitud } from './solicitud';

const DATOS: DatosSolicitud = {
  direccion: 'Cra 23 # 45-12, torre 2',
  indicaciones: 'Llaves en portería',
  notas: '',
  coordenadas: { latitud: 5.0703, longitud: -75.5138 },
  fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
};
const SELECCION = { tipoLavadoId: 'tipo-1', vehiculoId: 'veh-1' };

// Generador de ids distintos para poder ver cuándo se genera uno nuevo.
const generador = () => {
  let n = 0;
  return vi.fn(() => `id-${++n}`);
};

describe('huellaSolicitud', () => {
  it('mismos datos → misma huella', () => {
    expect(huellaSolicitud({ ...DATOS }, { ...SELECCION })).toBe(huellaSolicitud(DATOS, SELECCION));
  });

  // Cada campo que viaja al backend debe cambiar la huella.
  it.each([
    ['la dirección', { ...DATOS, direccion: 'Cra 23 # 45-13, torre 2' }, SELECCION],
    ['las indicaciones', { ...DATOS, indicaciones: 'Llaves con el vigilante' }, SELECCION],
    ['las notas', { ...DATOS, notas: 'No usar cera' }, SELECCION],
    ['la latitud', { ...DATOS, coordenadas: { latitud: 5.0704, longitud: -75.5138 } }, SELECCION],
    ['la longitud', { ...DATOS, coordenadas: { latitud: 5.0703, longitud: -75.5139 } }, SELECCION],
    ['la fecha y hora', { ...DATOS, fechaHoraRecogida: '2026-10-07T12:30:00.000Z' }, SELECCION],
    ['el tipo de lavado', DATOS, { ...SELECCION, tipoLavadoId: 'tipo-2' }],
    ['el vehículo', DATOS, { ...SELECCION, vehiculoId: 'veh-2' }],
  ] as const)('cambiar %s → huella distinta', (_campo, datos, seleccion) => {
    expect(huellaSolicitud(datos, seleccion)).not.toBe(huellaSolicitud(DATOS, SELECCION));
  });

  it('las coordenadas ausentes y la fecha ausente también cuentan', () => {
    const sin = { ...DATOS, coordenadas: null, fechaHoraRecogida: null };
    expect(huellaSolicitud(sin, SELECCION)).not.toBe(huellaSolicitud(DATOS, SELECCION));
  });

  it('lo que el backend normaliza no cambia la huella (espacios de la dirección, indicaciones vacías)', () => {
    const base = huellaSolicitud(DATOS, SELECCION);
    expect(huellaSolicitud({ ...DATOS, direccion: '   Cra 23 # 45-12, torre 2  ' }, SELECCION)).toBe(base);
    expect(huellaSolicitud({ ...DATOS, indicaciones: '  Llaves en portería ' }, SELECCION)).toBe(base);

    const sinIndicaciones = huellaSolicitud({ ...DATOS, indicaciones: '' }, SELECCION);
    expect(huellaSolicitud({ ...DATOS, indicaciones: '   \n ' }, SELECCION)).toBe(sinIndicaciones);
    expect(sinIndicaciones).not.toBe(base);
  });
});

describe('resolverIdSolicitud', () => {
  const huella = huellaSolicitud(DATOS, SELECCION);

  it('sin id previo genera uno nuevo y lo guarda con su huella', () => {
    const generar = generador();
    expect(resolverIdSolicitud(null, huella, generar)).toEqual({ id: 'id-1', huella });
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('mismos datos → el MISMO id, sin generar otro', () => {
    const generar = generador();
    const primero = resolverIdSolicitud(null, huella, generar);
    const segundo = resolverIdSolicitud(primero, huellaSolicitud({ ...DATOS }, { ...SELECCION }), generar);
    expect(segundo.id).toBe(primero.id);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['la dirección', { ...DATOS, direccion: 'Calle 10 # 5-20' }, SELECCION],
    ['las indicaciones', { ...DATOS, indicaciones: '' }, SELECCION],
    ['la latitud', { ...DATOS, coordenadas: { latitud: 6, longitud: -75.5138 } }, SELECCION],
    ['la longitud', { ...DATOS, coordenadas: { latitud: 5.0703, longitud: -76 } }, SELECCION],
    ['la fecha y hora', { ...DATOS, fechaHoraRecogida: '2026-10-08T12:00:00.000Z' }, SELECCION],
    ['el tipo de lavado', DATOS, { ...SELECCION, tipoLavadoId: 'tipo-2' }],
    ['el vehículo', DATOS, { ...SELECCION, vehiculoId: 'veh-2' }],
  ] as const)('si cambia %s → id NUEVO', (_campo, datos, seleccion) => {
    const generar = generador();
    const primero = resolverIdSolicitud(null, huella, generar);
    const segundo = resolverIdSolicitud(primero, huellaSolicitud(datos, seleccion), generar);
    expect(segundo.id).not.toBe(primero.id);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it('volver a poner los datos originales después de un cambio genera otro id (no recupera el viejo)', () => {
    const generar = generador();
    const a = resolverIdSolicitud(null, huella, generar);
    const b = resolverIdSolicitud(a, huellaSolicitud({ ...DATOS, direccion: 'Otra 12-34' }, SELECCION), generar);
    const c = resolverIdSolicitud(b, huella, generar);
    expect(new Set([a.id, b.id, c.id]).size).toBe(3);
  });
});

describe('debeReutilizarId', () => {
  it.each([
    ['sin respuesta (sin red)', { message: 'Network Error' }, true],
    ['tiempo agotado (sin respuesta)', { code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded' }, true],
    ['error 500', { response: { status: 500 } }, true],
    ['error 502', { response: { status: 502 } }, true],
    ['error 503', { response: { status: 503 } }, true],
    ['error 400', { response: { status: 400 } }, false],
    ['error 401', { response: { status: 401 } }, false],
    ['error 403', { response: { status: 403 } }, false],
    ['error 404', { response: { status: 404 } }, false],
    ['error 409 (límite o id ajeno)', { response: { status: 409 } }, false],
  ])('%s → %s', (_nombre, error, esperado) => {
    expect(debeReutilizarId(error)).toBe(esperado);
  });

  it('un error que no es de red ni de servidor (por ejemplo, de la propia app) no impide reutilizar', () => {
    expect(debeReutilizarId(new Error('algo falló'))).toBe(true);
    expect(debeReutilizarId(undefined)).toBe(true);
    expect(debeReutilizarId(null)).toBe(true);
  });
});

describe('idTrasError', () => {
  const guardado: IdSolicitud = { id: 'id-1', huella: 'h' };

  it('con resultado incierto conserva el id', () => {
    expect(idTrasError(guardado, { message: 'Network Error' })).toBe(guardado);
    expect(idTrasError(guardado, { response: { status: 500 } })).toBe(guardado);
  });

  it('con un rechazo 4xx descarta el id', () => {
    expect(idTrasError(guardado, { response: { status: 400 } })).toBeNull();
    expect(idTrasError(guardado, { response: { status: 409 } })).toBeNull();
  });
});

describe('403 de política de servicio pendiente (HU28, RF-20)', () => {
  const guardado: IdSolicitud = { id: 'id-1', huella: 'h' };
  const pendiente = { response: { status: 403, data: { message: 'Debes aceptar la política de servicio y cancelación', code: 'POLITICA_SERVICIO_PENDIENTE' } } };

  it('debeReutilizarId es verdadero SOLO con el código de política pendiente', () => {
    expect(debeReutilizarId(pendiente)).toBe(true);
    expect(debeReutilizarId({ response: { status: 403, data: { message: 'Verifica tu identidad para solicitar un servicio' } } })).toBe(false);
    expect(debeReutilizarId({ response: { status: 403, data: { message: 'No tienes permiso para esta acción' } } })).toBe(false);
    expect(debeReutilizarId({ response: { status: 403, data: { message: 'x', code: 'OTRO' } } })).toBe(false);
  });

  it('idTrasError conserva el id con ese 403', () => {
    expect(idTrasError(guardado, pendiente)).toBe(guardado);
  });

  it('los demás 4xx siguen descartando el id (400, 401, 403 de otro tipo, 404, 409 incluido el de un id ajeno)', () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(idTrasError(guardado, { response: { status, data: {} } })).toBeNull();
    }
    expect(idTrasError(guardado, { response: { status: 409, data: { code: 'VERSION_NO_VIGENTE' } } })).toBeNull();
  });
});

describe('secuencia de confirmar (lo que hace la pantalla de resumen)', () => {
  // Reproduce, con las funciones puras, cada intento de «Confirmar solicitud».
  const intentar = (previo: IdSolicitud | null, datos: DatosSolicitud, generar: () => string) =>
    resolverIdSolicitud(previo, huellaSolicitud(datos, SELECCION), generar);

  it('confirmar → fallo de red → reintento SIN editar: el mismo id', () => {
    const generar = generador();
    const primero = intentar(null, DATOS, generar);
    const guardado = idTrasError(primero, { message: 'Network Error' });
    const reintento = intentar(guardado, DATOS, generar);
    expect(reintento.id).toBe(primero.id);
  });

  it('confirmar → fallo de red → se EDITA algo → reintento: id nuevo', () => {
    const generar = generador();
    const primero = intentar(null, DATOS, generar);
    const guardado = idTrasError(primero, { response: { status: 503 } });
    const reintento = intentar(guardado, { ...DATOS, direccion: 'Cra 23 # 45-12, torre 3' }, generar);
    expect(reintento.id).not.toBe(primero.id);
  });

  it('confirmar → el servidor rechaza (4xx) → reintento: id nuevo aunque no se edite nada', () => {
    const generar = generador();
    const primero = intentar(null, DATOS, generar);
    const guardado = idTrasError(primero, { response: { status: 409 } });
    expect(guardado).toBeNull();
    const reintento = intentar(guardado, DATOS, generar);
    expect(reintento.id).not.toBe(primero.id);
  });

  it('escenario 3: respuesta perdida → la política cambia → 403 pendiente → se acepta → reintento con el MISMO id (200 con el servicio ya creado)', () => {
    const generar = generador();
    const pendiente = { response: { status: 403, data: { code: 'POLITICA_SERVICIO_PENDIENTE' } } };
    // 1) El primer envío creó el servicio pero la respuesta se perdió: se conserva el id.
    const primero = intentar(null, DATOS, generar);
    let guardado = idTrasError(primero, { message: 'Network Error' });
    // 2) El reintento recibe el 403 de política pendiente: el id se conserva.
    const segundo = intentar(guardado, DATOS, generar);
    expect(segundo.id).toBe(primero.id);
    guardado = idTrasError(segundo, pendiente);
    expect(guardado).not.toBeNull();
    // 3) Tras aceptar, el reintento usa el mismo id (el backend devuelve 200 con el servicio que ya existía).
    const tercero = intentar(guardado, DATOS, generar);
    expect(tercero.id).toBe(primero.id);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('tras el 403 pendiente, si se EDITA algo antes de reintentar, el id se renueva (límite que ya existía de la huella)', () => {
    const generar = generador();
    const pendiente = { response: { status: 403, data: { code: 'POLITICA_SERVICIO_PENDIENTE' } } };
    const primero = intentar(null, DATOS, generar);
    const guardado = idTrasError(primero, pendiente);
    const reintento = intentar(guardado, { ...DATOS, direccion: 'Cra 23 # 45-12, torre 3' }, generar);
    expect(reintento.id).not.toBe(primero.id);
  });

  it('dos fallos de red seguidos sin editar siguen usando el mismo id', () => {
    const generar = generador();
    let guardado: IdSolicitud | null = null;
    const ids = new Set<string>();
    for (let i = 0; i < 3; i += 1) {
      const actual = intentar(guardado, DATOS, generar);
      ids.add(actual.id);
      guardado = idTrasError(actual, { code: 'ECONNABORTED', message: 'timeout' });
    }
    expect(ids.size).toBe(1);
    expect(generar).toHaveBeenCalledTimes(1);
  });
});
