import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iniciarConsultaPeriodica } from './consultaPeriodica';

// HU15 · T33 · RH15-04, RH15-67. La consulta periódica del reporte mientras se genera: se programa con temporizadores (nunca con el reloj del
// teléfono), espera la respuesta antes de programar la siguiente (no se pisan las peticiones), sigue tras un fallo y no habla después de detenerla.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const pausa = () => vi.advanceTimersByTimeAsync(0);

function armar(opciones: { consultar?: () => Promise<string>; intervalo?: (v: string) => number | null; primero?: number | null } = {}) {
  const respuestas: string[] = [];
  const fallos: unknown[] = [];
  const consultar = vi.fn(opciones.consultar ?? (async () => 'generando'));
  const parar = iniciarConsultaPeriodica<string>({
    consultar,
    intervaloDe: opciones.intervalo ?? ((v) => (v === 'generando' ? 3000 : null)),
    alResponder: (v) => respuestas.push(v),
    alFallar: (e) => fallos.push(e),
    primerIntervaloMs: opciones.primero === undefined ? 3000 : opciones.primero,
  });
  return { consultar, respuestas, fallos, parar };
}

describe('iniciarConsultaPeriodica', () => {
  it('NO consulta de inmediato: la carga inicial es de quien la inicia; la primera consulta sale tras el intervalo', async () => {
    const { consultar, parar } = armar();
    expect(consultar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2999);
    expect(consultar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(consultar).toHaveBeenCalledTimes(1);
    parar();
  });

  it('consulta cada 3 s mientras el estado sea «generando» y para solo cuando deja de serlo', async () => {
    let n = 0;
    const { consultar, respuestas, parar } = armar({ consultar: async () => (++n < 3 ? 'generando' : 'borrador_ia') });
    await vi.advanceTimersByTimeAsync(3000);
    await vi.advanceTimersByTimeAsync(3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(respuestas).toEqual(['generando', 'generando', 'borrador_ia']);
    // Ya no es «generando»: no se programa nada más.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
    parar();
  });

  it('no pisa peticiones: la siguiente se programa DESPUÉS de que responde la anterior', async () => {
    let resolver: (v: string) => void = () => undefined;
    const consultar = vi.fn(() => new Promise<string>((ok) => (resolver = ok)));
    const parar = iniciarConsultaPeriodica<string>({ consultar, intervaloDe: () => 3000, alResponder: () => undefined, alFallar: () => undefined, primerIntervaloMs: 3000 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(consultar).toHaveBeenCalledTimes(1);
    // La petición tarda 20 s: durante ese tiempo no sale otra.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(consultar).toHaveBeenCalledTimes(1);
    resolver('generando');
    await pausa();
    await vi.advanceTimersByTimeAsync(3000);
    expect(consultar).toHaveBeenCalledTimes(2);
    parar();
  });

  it('un fallo se avisa y la consulta SIGUE (con el mismo intervalo), para recuperarse sin conexión', async () => {
    const consultar = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue('generando');
    const fallos: unknown[] = [];
    const respuestas: string[] = [];
    const parar = iniciarConsultaPeriodica<string>({
      consultar,
      intervaloDe: () => 3000,
      alResponder: (v) => respuestas.push(v),
      alFallar: (e) => fallos.push(e),
      primerIntervaloMs: 3000,
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(fallos).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(respuestas).toEqual(['generando']);
    parar();
  });

  it('al detenerla no quedan temporizadores y no habla aunque una petición siga en vuelo', async () => {
    let resolver: (v: string) => void = () => undefined;
    const respuestas: string[] = [];
    const consultar = vi.fn(() => new Promise<string>((ok) => (resolver = ok)));
    const parar = iniciarConsultaPeriodica<string>({ consultar, intervaloDe: () => 3000, alResponder: (v) => respuestas.push(v), alFallar: () => undefined, primerIntervaloMs: 3000 });
    await vi.advanceTimersByTimeAsync(3000);
    parar();
    resolver('generando');
    await pausa();
    expect(respuestas).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(consultar).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('detenerla antes de la primera consulta cancela el temporizador', async () => {
    const consultar = vi.fn(async () => 'generando');
    const parar = iniciarConsultaPeriodica<string>({ consultar, intervaloDe: () => 3000, alResponder: () => undefined, alFallar: () => undefined, primerIntervaloMs: 3000 });
    expect(vi.getTimerCount()).toBe(1);
    parar();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(consultar).not.toHaveBeenCalled();
  });

  it('sin intervalo inicial (el estado ya no es «generando») no programa nada', () => {
    const parar = iniciarConsultaPeriodica<string>({ consultar: async () => 'x', intervaloDe: () => null, alResponder: () => undefined, alFallar: () => undefined, primerIntervaloMs: null });
    expect(vi.getTimerCount()).toBe(0);
    parar();
  });

  it('detenerla dos veces no falla', () => {
    const { parar } = armar();
    parar();
    expect(() => parar()).not.toThrow();
  });

  it('un error en alResponder no mata la consulta', async () => {
    let n = 0;
    const parar = iniciarConsultaPeriodica<string>({
      consultar: async () => 'generando',
      intervaloDe: () => 3000,
      alResponder: () => {
        n += 1;
        if (n === 1) throw new Error('falló la pantalla');
      },
      alFallar: () => undefined,
      primerIntervaloMs: 3000,
    });
    await vi.advanceTimersByTimeAsync(3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(n).toBe(2);
    parar();
  });
});
