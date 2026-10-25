import { describe, expect, it, vi } from 'vitest';
import { ErrorComparativoApp } from '../domain/errores';
import { CLAVE_MASIVA_CONFIRMAR, claveAngulo, claveDiferencia, estaOcupado } from '../domain/ocupacion';
import type { VistaComparativo } from '../domain/tipos';
import { crearControladorAcciones } from './controladorAcciones';

// HU19 · T38 (ajuste de UX) — El controlador de las acciones del conductor lleva el «en curso» por objetivo. Sin React: la pantalla solo lo envuelve en un hook.
const vista = (marca: string): VistaComparativo => ({ estado: 'borrador_manual', modo: 'manual', textoModo: marca, sinBasePreexistentes: false, advertencias: [], porcentajeProvisional: true, explicacionPorcentaje: '', explicacionCobertura: '', angulosExigidos: 0, angulosComparables: 0, sinRespuesta: false, angulos: [] });

// Una promesa que se resuelve o rechaza a mano: así una acción queda «en curso» el tiempo que la prueba quiera.
function pendiente<T>() {
  let resolver!: (valor: T) => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((ok, no) => {
    resolver = ok;
    rechazar = no;
  });
  return { promesa, resolver, rechazar };
}
const tick = () => new Promise((ok) => setTimeout(ok, 0));

function armar() {
  const api = {
    auditar: vi.fn(async () => ({ estado: 'confirmada', categoria: null, marca: 'igual' })),
    agregar: vi.fn(async () => ({ id: 'n1', categoria: 'dano_nuevo' })),
    marcarAngulo: vi.fn(async () => ({ marca: 'igual', repetida: false })),
    confirmarSinDiferencias: vi.fn(async () => ({ marcados: 2 })),
    confirmar: vi.fn(async () => ({ repetida: false })),
    obtener: vi.fn(async () => vista('actual')),
  };
  const vistas: VistaComparativo[] = [];
  const estados: { ocupadas: ReadonlySet<string>; error: string | null }[] = [];
  const controlador = crearControladorAcciones({
    servicioId: 'srv',
    api: api as never,
    alActualizar: (v) => vistas.push(v),
    alCambiar: (e) => estados.push(e),
  });
  const ultimo = () => estados[estados.length - 1] ?? { ocupadas: new Set<string>(), error: null };
  return { api, vistas, estados, controlador, ultimo };
}

describe('el «en curso» es por objetivo', () => {
  it('con una marca en curso en un ángulo, el de ese ángulo está ocupado y los demás ángulos y diferencias NO', async () => {
    const t = armar();
    const espera = pendiente<{ marca: string; repetida: boolean }>();
    t.api.marcarAngulo.mockReturnValueOnce(espera.promesa as never);
    const accion = t.controlador.marcarAngulo('frente', 'igual');
    await tick();
    const { ocupadas } = t.ultimo();
    expect(estaOcupado(ocupadas, claveAngulo('frente'))).toBe(true);
    expect(estaOcupado(ocupadas, claveAngulo('atras'))).toBe(false);
    expect(estaOcupado(ocupadas, claveDiferencia('d1'))).toBe(false);
    espera.resolver({ marca: 'igual', repetida: false });
    expect(await accion).toBe(true);
    expect(t.ultimo().ocupadas.size).toBe(0);
  });

  it('con una diferencia en curso, las demás diferencias y los ángulos siguen usables y SE PUEDEN usar a la vez', async () => {
    const t = armar();
    const espera = pendiente<unknown>();
    t.api.auditar.mockReturnValueOnce(espera.promesa as never);
    const primera = t.controlador.auditar('d1', { accion: 'confirmar' });
    await tick();
    expect(estaOcupado(t.ultimo().ocupadas, claveDiferencia('d1'))).toBe(true);
    expect(estaOcupado(t.ultimo().ocupadas, claveDiferencia('d2'))).toBe(false);
    // Otra diferencia y otro ángulo se usan mientras la primera sigue en curso.
    expect(await t.controlador.auditar('d2', { accion: 'descartar' })).toBe(true);
    expect(await t.controlador.marcarAngulo('atras', 'igual')).toBe(true);
    expect(t.api.auditar).toHaveBeenCalledTimes(2);
    expect(t.api.marcarAngulo).toHaveBeenCalledTimes(1);
    espera.resolver({ estado: 'confirmada', categoria: null, marca: 'igual' });
    await primera;
    expect(t.ultimo().ocupadas.size).toBe(0);
  });

  it('agregar una diferencia ocupa solo su ángulo', async () => {
    const t = armar();
    const espera = pendiente<{ id: string; categoria: string }>();
    t.api.agregar.mockReturnValueOnce(espera.promesa as never);
    const accion = t.controlador.agregar({ angulo: 'frente', tipo: 'golpe' });
    await tick();
    expect(estaOcupado(t.ultimo().ocupadas, claveAngulo('frente'))).toBe(true);
    expect(estaOcupado(t.ultimo().ocupadas, claveAngulo('atras'))).toBe(false);
    espera.resolver({ id: 'n1', categoria: 'dano_nuevo' });
    expect(await accion).toBe(true);
  });
});

describe('el toque doble sobre el mismo objetivo envía una sola petición', () => {
  it('dos toques seguidos en la misma diferencia → una llamada; el segundo no hace nada', async () => {
    const t = armar();
    const espera = pendiente<unknown>();
    t.api.auditar.mockReturnValueOnce(espera.promesa as never);
    const primero = t.controlador.auditar('d1', { accion: 'confirmar' });
    const segundo = await t.controlador.auditar('d1', { accion: 'confirmar' });
    expect(segundo).toBe(false);
    expect(t.api.auditar).toHaveBeenCalledTimes(1);
    espera.resolver({ estado: 'confirmada', categoria: null, marca: 'igual' });
    expect(await primero).toBe(true);
    // Ya libre, vuelve a funcionar.
    expect(await t.controlador.auditar('d1', { accion: 'descartar' })).toBe(true);
    expect(t.api.auditar).toHaveBeenCalledTimes(2);
  });

  it('dos toques seguidos en «Sin diferencias» del mismo ángulo → una llamada', async () => {
    const t = armar();
    const espera = pendiente<{ marca: string; repetida: boolean }>();
    t.api.marcarAngulo.mockReturnValueOnce(espera.promesa as never);
    const primero = t.controlador.marcarAngulo('frente', 'igual');
    expect(await t.controlador.marcarAngulo('frente', 'igual')).toBe(false);
    expect(t.api.marcarAngulo).toHaveBeenCalledTimes(1);
    espera.resolver({ marca: 'igual', repetida: false });
    await primero;
  });
});

describe('las acciones masivas bloquean todo mientras corren', () => {
  it('«Confirmar reporte» en curso: todo está ocupado y ninguna otra acción arranca', async () => {
    const t = armar();
    const espera = pendiente<{ repetida: boolean }>();
    t.api.confirmar.mockReturnValueOnce(espera.promesa as never);
    const masiva = t.controlador.confirmarReporte();
    await tick();
    expect(t.ultimo().ocupadas.has(CLAVE_MASIVA_CONFIRMAR)).toBe(true);
    expect(estaOcupado(t.ultimo().ocupadas, claveAngulo('cualquiera'))).toBe(true);
    expect(await t.controlador.marcarAngulo('frente', 'igual')).toBe(false);
    expect(await t.controlador.confirmarReporte()).toBe(false);
    expect(t.api.marcarAngulo).not.toHaveBeenCalled();
    expect(t.api.confirmar).toHaveBeenCalledTimes(1);
    espera.resolver({ repetida: false });
    expect(await masiva).toBe(true);
  });

  it('una masiva no arranca si hay una acción de un objetivo en curso', async () => {
    const t = armar();
    const espera = pendiente<unknown>();
    t.api.auditar.mockReturnValueOnce(espera.promesa as never);
    const accion = t.controlador.auditar('d1', { accion: 'confirmar' });
    expect(await t.controlador.confirmarSinDiferencias()).toBe(false);
    expect(t.api.confirmarSinDiferencias).not.toHaveBeenCalled();
    espera.resolver({ estado: 'confirmada', categoria: null, marca: 'igual' });
    await accion;
  });
});

describe('errores', () => {
  it('muestra el mensaje en español del error conocido (incluido el 429) y libera el objetivo', async () => {
    const t = armar();
    t.api.auditar.mockRejectedValueOnce(new ErrorComparativoApp('Demasiados intentos. Espera unos segundos.', 'DEMASIADAS_PETICIONES', 429, true, 7));
    expect(await t.controlador.auditar('d1', { accion: 'confirmar' })).toBe(false);
    expect(t.ultimo().error).toBe('Demasiados intentos. Espera unos segundos.');
    expect(t.ultimo().ocupadas.size).toBe(0);
    // Un 429 no relee el reporte (solo el 409).
    expect(t.api.obtener).not.toHaveBeenCalled();
  });

  it('un error desconocido sale con el mensaje genérico, nunca el crudo', async () => {
    const t = armar();
    t.api.marcarAngulo.mockRejectedValueOnce(new Error('boom interno'));
    await t.controlador.marcarAngulo('frente', 'igual');
    expect(t.ultimo().error).toMatch(/No pudimos completar/);
    expect(t.ultimo().error).not.toMatch(/boom/);
  });

  it('un 409 vuelve a leer el reporte para mostrar la verdad', async () => {
    const t = armar();
    t.api.confirmar.mockRejectedValueOnce(new ErrorComparativoApp('El reporte ya no admite este cambio.', 'REPORTE_NO_ADMITE_CAMBIOS', 409, true));
    expect(await t.controlador.confirmarReporte()).toBe(false);
    expect(t.api.obtener).toHaveBeenCalledTimes(1);
    expect(t.vistas).toHaveLength(1);
    expect(t.ultimo().error).toBe('El reporte ya no admite este cambio.');
  });

  it('un error de una acción NO deja ocupado a otro objetivo, y limpiarError lo quita', async () => {
    const t = armar();
    t.api.auditar.mockRejectedValueOnce(new ErrorComparativoApp('x', 'DATOS_INVALIDOS', 400, true));
    await t.controlador.auditar('d1', { accion: 'confirmar' });
    expect(t.ultimo().error).toBe('x');
    t.controlador.limpiarError();
    expect(t.ultimo().error).toBeNull();
  });
});

describe('la vista siempre es la última del servidor', () => {
  it('al terminar relee y entrega la vista; una respuesta vieja que llega tarde NO pisa a la nueva', async () => {
    const t = armar();
    const vieja = pendiente<VistaComparativo>();
    t.api.obtener.mockReturnValueOnce(vieja.promesa as never).mockResolvedValueOnce(vista('nueva'));
    const a = t.controlador.marcarAngulo('frente', 'igual'); // su lectura (la 1.ª) queda colgada
    const b = t.controlador.marcarAngulo('atras', 'igual'); // su lectura (la 2.ª) responde enseguida
    await b;
    expect(t.vistas.map((v) => v.textoModo)).toEqual(['nueva']);
    vieja.resolver(vista('vieja'));
    await a;
    expect(t.vistas.map((v) => v.textoModo)).toEqual(['nueva']);
  });
});
