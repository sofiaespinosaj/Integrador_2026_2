import { describe, expect, it } from 'vitest';
import type { Trazabilidad } from '../domain/tipos';
import { crearCargadorTrazabilidad, estadoInicial, type EstadoTrazabilidad } from './cargadorTrazabilidad';

const traza = (generadoAt: string, estado = 'solicitado'): Trazabilidad => ({
  servicioId: 'srv-1',
  estado,
  generadoAt,
  eventos: [],
});
const T1 = '2026-10-07T20:00:00.000Z';
const T2 = '2026-10-07T20:00:05.000Z';

// Una promesa que se resuelve o rechaza a mano, para ordenar las respuestas a voluntad.
function diferida<T>() {
  let resolver!: (v: T) => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((res, rej) => ((resolver = res), (rechazar = rej)));
  return { promesa, resolver, rechazar };
}

function armar(obtener: () => Promise<Trazabilidad>) {
  const estados: EstadoTrazabilidad[] = [];
  const cargador = crearCargadorTrazabilidad(obtener, (e) => estados.push(e));
  return { cargador, estados, ultimo: () => estados[estados.length - 1] };
}

describe('crearCargadorTrazabilidad', () => {
  it('carga los datos y deja de estar cargando', async () => {
    const { cargador, ultimo } = armar(async () => traza(T1));
    await cargador.recargar();
    expect(ultimo()).toEqual({ cargando: false, datos: traza(T1), error: null });
  });

  it('un error sin datos previos: deja el error y sin datos', async () => {
    const fallo = { response: { status: 404 } };
    const { cargador, ultimo } = armar(async () => Promise.reject(fallo));
    await cargador.recargar();
    expect(ultimo()).toEqual({ cargando: false, datos: null, error: fallo });
  });

  it('un error en una recarga conserva los datos anteriores', async () => {
    const respuestas = [() => Promise.resolve(traza(T1)), () => Promise.reject(new Error('red'))];
    const { cargador, ultimo } = armar(() => respuestas.shift()!());
    await cargador.recargar();
    await cargador.recargar();
    expect(ultimo().datos).toEqual(traza(T1));
    expect(ultimo().error).toBeInstanceOf(Error);
  });

  it('una recarga que sale bien limpia el error', async () => {
    const respuestas = [() => Promise.reject(new Error('red')), () => Promise.resolve(traza(T1))];
    const { cargador, ultimo } = armar(() => respuestas.shift()!());
    await cargador.recargar();
    await cargador.recargar();
    expect(ultimo()).toEqual({ cargando: false, datos: traza(T1), error: null });
  });

  it('respuestas desordenadas: la lectura vieja que llega tarde se descarta', async () => {
    const primera = diferida<Trazabilidad>();
    const segunda = diferida<Trazabilidad>();
    const cola = [primera.promesa, segunda.promesa];
    const { cargador, ultimo } = armar(() => cola.shift()!);
    const a = cargador.recargar();
    const b = cargador.recargar();
    segunda.resolver(traza(T2, 'conductor_asignado'));
    await b;
    primera.resolver(traza(T1, 'solicitado'));
    await a;
    expect(ultimo().datos?.estado).toBe('conductor_asignado');
  });

  it('el error de una lectura vieja que llega tarde no pisa los datos nuevos', async () => {
    const primera = diferida<Trazabilidad>();
    const segunda = diferida<Trazabilidad>();
    const cola = [primera.promesa, segunda.promesa];
    const { cargador, ultimo } = armar(() => cola.shift()!);
    const a = cargador.recargar();
    const b = cargador.recargar();
    segunda.resolver(traza(T2));
    await b;
    primera.rechazar(new Error('tarde'));
    await a;
    expect(ultimo()).toEqual({ cargando: false, datos: traza(T2), error: null });
  });

  it('una respuesta con generadoAt anterior al ya mostrado se descarta', async () => {
    const respuestas = [traza(T2, 'conductor_asignado'), traza(T1, 'solicitado')];
    const { cargador, ultimo } = armar(async () => respuestas.shift()!);
    await cargador.recargar();
    await cargador.recargar();
    expect(ultimo().datos?.estado).toBe('conductor_asignado');
  });

  it('reiniciar vuelve al estado inicial', async () => {
    const { cargador, ultimo } = armar(async () => traza(T1));
    await cargador.recargar();
    cargador.reiniciar();
    expect(ultimo()).toEqual(estadoInicial);
  });
});
