import { describe, expect, it, vi } from 'vitest';
import { ErrorInspeccionApp } from '../domain/errores';
import { ESTADO_INICIAL_FINAL, esFalloDeRed, reducirInspeccionFinal } from '../domain/estadoFinal';
import type { VistaInspeccionFinal } from '../domain/tiposFinal';
import { cargarInspeccionFinal, comprobarAvanceFinal, ejecutarOperacion, msHastaRefrescarGuia } from './casosFinal';

// HU18 · T29 · D18, RH18-56, RH18-95, CA-22, CA-26. La lógica de los hooks de la inspección final, sin React: estado de la pantalla (que
// CONSERVA la última vista y NO guarda nada para después: no hay cola local), detección de falta de red, carga con modo lectura y la
// comprobación del avance para el botón de entrega (FALLA CERRADO).
const vista = (extra: Partial<VistaInspeccionFinal> = {}): VistaInspeccionFinal => ({
  servicioId: 's1', iniciada: true, cerrada: false, version: 1, puedeCerrar: false, faltan: [], excepcionesActivas: 0, maxExcepciones: 3, motivos: [],
  angulos: [{
    id: 'a', etiqueta: 'A', instruccion: 'x', obligatorio: true, orientacion: 'apaisada', silueta: 'frente', orden: 1, estado: 'pendiente', fotoId: null,
    intento: null, aceptable: null, problemas: [], conAdvertencias: false, exigido: true, tieneFotoInicial: true, excepcion: null,
  }],
  ...extra,
});
const error = (code: string, status?: number) => new ErrorInspeccionApp('mensaje', code, status, status !== undefined);

describe('esFalloDeRed', () => {
  it('solo SIN_CONEXION y TIEMPO_AGOTADO', () => {
    expect(esFalloDeRed('SIN_CONEXION')).toBe(true);
    expect(esFalloDeRed('TIEMPO_AGOTADO')).toBe(true);
    for (const c of ['TOPE_EXCEPCIONES', 'NO_DISPONIBLE', '', undefined, null, 5]) expect(esFalloDeRed(c as never)).toBe(false);
  });
});

describe('reducirInspeccionFinal (D18: se conserva la última vista, sin cola)', () => {
  it('carga correcta: guarda la vista y, si está cerrada o es lectura, solo lectura', () => {
    const s = reducirInspeccionFinal(ESTADO_INICIAL_FINAL, { tipo: 'ok', vista: vista(), lectura: false });
    expect(s).toMatchObject({ estado: 'lista', soloLectura: false, error: null, sinConexion: false });
    expect(reducirInspeccionFinal(s, { tipo: 'ok', vista: vista({ cerrada: true }), lectura: false }).soloLectura).toBe(true);
    expect(reducirInspeccionFinal(s, { tipo: 'ok', vista: vista(), lectura: true }).soloLectura).toBe(true);
  });

  it('un fallo al recargar NO borra la última vista cargada, y marca sin conexión solo si fue de red', () => {
    const con = reducirInspeccionFinal(ESTADO_INICIAL_FINAL, { tipo: 'ok', vista: vista(), lectura: false });
    const red = reducirInspeccionFinal(con, { tipo: 'fallo', mensaje: 'Sin conexión', codigo: 'SIN_CONEXION' });
    expect(red.vista).not.toBeNull();
    expect(red).toMatchObject({ estado: 'error', sinConexion: true, error: 'Sin conexión' });
    const otro = reducirInspeccionFinal(con, { tipo: 'fallo', mensaje: 'Algo', codigo: 'NO_DISPONIBLE' });
    expect(otro.sinConexion).toBe(false);
    expect(otro.vista).not.toBeNull();
  });

  it('recargar pasa a «cargando» sin perder la vista; una carga buena quita sin conexión', () => {
    let s = reducirInspeccionFinal(ESTADO_INICIAL_FINAL, { tipo: 'ok', vista: vista(), lectura: false });
    s = reducirInspeccionFinal(s, { tipo: 'fallo', mensaje: 'x', codigo: 'SIN_CONEXION' });
    s = reducirInspeccionFinal(s, { tipo: 'cargando' });
    expect(s).toMatchObject({ estado: 'cargando', sinConexion: true });
    expect(s.vista).not.toBeNull();
    s = reducirInspeccionFinal(s, { tipo: 'ok', vista: vista(), lectura: false });
    expect(s.sinConexion).toBe(false);
  });

  it('una operación (cerrar, excepción) que falla por red activa sin conexión; una que falla por otra causa no; una buena la quita', () => {
    const con = reducirInspeccionFinal(ESTADO_INICIAL_FINAL, { tipo: 'ok', vista: vista(), lectura: false });
    const red = reducirInspeccionFinal(con, { tipo: 'operacion_fallo', codigo: 'SIN_CONEXION' });
    expect(red.sinConexion).toBe(true);
    expect(red.estado).toBe('lista');
    expect(reducirInspeccionFinal(con, { tipo: 'operacion_fallo', codigo: 'TOPE_EXCEPCIONES' }).sinConexion).toBe(false);
    expect(reducirInspeccionFinal(red, { tipo: 'operacion_ok' }).sinConexion).toBe(false);
  });

  it('actualizar la vista (tras cerrar) la reemplaza sin ir a la red', () => {
    const con = reducirInspeccionFinal(ESTADO_INICIAL_FINAL, { tipo: 'ok', vista: vista(), lectura: false });
    const cerrada = reducirInspeccionFinal(con, { tipo: 'vista', vista: vista({ cerrada: true }) });
    expect(cerrada.soloLectura).toBe(true);
    expect(cerrada.vista?.cerrada).toBe(true);
  });

  it('el estado inicial es «cargando» y no tiene vista', () => {
    expect(ESTADO_INICIAL_FINAL).toMatchObject({ estado: 'cargando', vista: null, error: null, sinConexion: false, soloLectura: false });
  });
});

describe('cargarInspeccionFinal', () => {
  it('abre (o retoma) la final y no es lectura', async () => {
    const api = { abrir: vi.fn(async () => vista()), obtener: vi.fn() };
    expect(await cargarInspeccionFinal(api, 's1')).toEqual({ vista: vista(), lectura: false });
    expect(api.obtener).not.toHaveBeenCalled();
  });

  it('si el servicio ya no está en camino de regreso (ESTADO_SERVICIO_INVALIDO_FINAL) solo LEE, en modo lectura', async () => {
    const api = { abrir: vi.fn(async () => { throw error('ESTADO_SERVICIO_INVALIDO_FINAL', 409); }), obtener: vi.fn(async () => vista({ cerrada: true })) };
    expect(await cargarInspeccionFinal(api, 's1')).toEqual({ vista: vista({ cerrada: true }), lectura: true });
  });

  it('cualquier otro error se propaga tal cual', async () => {
    const api = { abrir: vi.fn(async () => { throw error('SIN_CONEXION'); }), obtener: vi.fn() };
    await expect(cargarInspeccionFinal(api, 's1')).rejects.toMatchObject({ code: 'SIN_CONEXION' });
    expect(api.obtener).not.toHaveBeenCalled();
  });
});

describe('ejecutarOperacion (cerrar, excepciones: sin cola local)', () => {
  it('éxito: avisa operacion_ok y devuelve el resultado', async () => {
    const eventos: string[] = [];
    const r = await ejecutarOperacion(async () => 7, (e) => eventos.push(e.tipo));
    expect(r).toBe(7);
    expect(eventos).toEqual(['operacion_ok']);
  });

  it('fallo: avisa el código, vuelve a lanzar el MISMO error y no reintenta ni encola', async () => {
    const eventos: { tipo: string; codigo?: string }[] = [];
    const e = error('SIN_CONEXION');
    const accion = vi.fn(async () => { throw e; });
    await expect(ejecutarOperacion(accion, (ev) => eventos.push(ev as never))).rejects.toBe(e);
    expect(accion).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual([{ tipo: 'operacion_fallo', codigo: 'SIN_CONEXION' }]);
  });

  it('un error que no es de la inspección también se propaga y no inventa un código de red', async () => {
    const eventos: { tipo: string; codigo?: string }[] = [];
    await expect(ejecutarOperacion(async () => { throw new Error('x'); }, (ev) => eventos.push(ev as never))).rejects.toThrow('x');
    expect(eventos[0].codigo).toBe('NO_DISPONIBLE');
  });
});

describe('comprobarAvanceFinal · FALLA CERRADO (RH18-56, CA-22)', () => {
  const exigidoCerrado = vista({ cerrada: true, angulos: vista().angulos.map((a) => ({ ...a, estado: 'confirmada' as const })) });

  it('lectura correcta → comprobación ok con el avance', async () => {
    const r = await comprobarAvanceFinal({ obtener: async () => exigidoCerrado }, 's1');
    expect(r.comprobacion).toBe('ok');
    expect(r.avance).toMatchObject({ cerrada: true });
  });

  it('error de red o de carga → comprobación «error» y SIN avance (nunca «cerrada»)', async () => {
    for (const e of [error('SIN_CONEXION'), error('NO_DISPONIBLE', 503), new Error('x'), error('NO_ENCONTRADO', 404)]) {
      const r = await comprobarAvanceFinal({ obtener: async () => { throw e; } }, 's1');
      expect(r).toEqual({ comprobacion: 'error', avance: null });
    }
  });

  it('una respuesta sin ángulos (forma rota) tampoco habilita: comprobación «error»', async () => {
    const r = await comprobarAvanceFinal({ obtener: async () => ({ ...vista(), angulos: [] }) }, 's1');
    expect(r).toEqual({ comprobacion: 'error', avance: null });
    const raro = await comprobarAvanceFinal({ obtener: async () => null as never }, 's1');
    expect(raro).toEqual({ comprobacion: 'error', avance: null });
  });
});

describe('msHastaRefrescarGuia', () => {
  it('refresca antes de que expire la URL (15 s de margen, mínimo 5 s) y no inventa valores', () => {
    expect(msHastaRefrescarGuia(180)).toBe(165_000);
    expect(msHastaRefrescarGuia(20)).toBe(5_000);
    expect(msHastaRefrescarGuia(0)).toBeNull();
    for (const malo of [Number.NaN, -1, undefined, null, '180', Infinity]) expect(msHastaRefrescarGuia(malo as never)).toBeNull();
  });
});
