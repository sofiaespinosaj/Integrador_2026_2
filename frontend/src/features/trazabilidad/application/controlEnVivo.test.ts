import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanalServicio, EstadoCanal, ManejadoresCanal } from '../infrastructure/canalServicio';
import { crearControlEnVivo } from './controlEnVivo';

const SERVICIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const INTERVALO = 15_000;

// Un canal simulado: guarda los manejadores para dispararlos a mano.
interface CanalFalso extends CanalServicio {
  manejadores: ManejadoresCanal;
  servicioId: string;
  cerrado: boolean;
}

function armar(estadoInicial = 'active') {
  const canales: CanalFalso[] = [];
  const recargar = vi.fn(async () => undefined);
  const conexiones: string[] = [];
  const oyentesApp = new Set<(e: string) => void>();
  const oyentesSesion = new Set<(t: string) => void>();
  let estadoApp = estadoInicial;
  const fabrica = vi.fn(async (servicioId: string, manejadores: ManejadoresCanal) => {
    const canal: CanalFalso = {
      manejadores,
      servicioId,
      cerrado: false,
      renovarToken: vi.fn(),
      cerrar: vi.fn(() => {
        canal.cerrado = true;
      }),
    };
    canales.push(canal);
    return canal;
  });
  const control = crearControlEnVivo({
    servicioId: SERVICIO,
    recargar,
    fabrica,
    intervaloRespaldoMs: INTERVALO,
    alCambiarConexion: (c) => conexiones.push(c),
    estadoApp: () => estadoApp,
    escucharEstadoApp: (cb) => (oyentesApp.add(cb), () => oyentesApp.delete(cb)),
    escucharRenovacionSesion: (cb) => (oyentesSesion.add(cb), () => oyentesSesion.delete(cb)),
  });
  return {
    control,
    canales,
    recargar,
    fabrica,
    conexiones,
    oyentesApp,
    oyentesSesion,
    ultimo: () => canales[canales.length - 1],
    cambiarApp: (e: string) => {
      estadoApp = e;
      for (const cb of [...oyentesApp]) cb(e);
    },
    estado: (c: CanalFalso, e: EstadoCanal) => c.manejadores.onEstado(e),
  };
}

// Deja correr las promesas pendientes (la fábrica es asíncrona).
const asentar = () => vi.advanceTimersByTimeAsync(0);

describe('crearControlEnVivo', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('abre un canal para el servicio y empieza «conectando»', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    expect(t.fabrica).toHaveBeenCalledWith(SERVICIO, expect.any(Object));
    expect(t.conexiones).toEqual(['conectando']);
    expect(t.recargar).not.toHaveBeenCalled();
  });

  it('al quedar SUBSCRIBED pasa a «en_vivo» y relee (reconcilia lo que pasó sin canal)', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    t.estado(t.ultimo(), 'SUBSCRIBED');
    expect(t.conexiones).toEqual(['conectando', 'en_vivo']);
    expect(t.recargar).toHaveBeenCalledTimes(1);
  });

  it('un evento dispara la relectura y su contenido no se usa (onCambio no recibe argumentos)', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    t.estado(t.ultimo(), 'SUBSCRIBED');
    t.recargar.mockClear();
    (t.ultimo().manejadores.onCambio as (...a: unknown[]) => void)({ new: { direccion_recogida: 'x' } });
    expect(t.recargar).toHaveBeenCalledTimes(1);
    expect(t.recargar).toHaveBeenCalledWith();
  });

  it('eventos duplicados solo provocan relecturas (el aplicador ordenado descarta lo viejo)', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    t.estado(t.ultimo(), 'SUBSCRIBED');
    t.recargar.mockClear();
    t.ultimo().manejadores.onCambio();
    t.ultimo().manejadores.onCambio();
    expect(t.recargar).toHaveBeenCalledTimes(2);
  });

  it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'] as const)(
    '%s → «respaldo» y relee cada 15 s',
    async (caida) => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      t.estado(t.ultimo(), 'SUBSCRIBED');
      t.recargar.mockClear();
      t.estado(t.ultimo(), caida);
      expect(t.conexiones.at(-1)).toBe('respaldo');
      await vi.advanceTimersByTimeAsync(INTERVALO - 1);
      expect(t.recargar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(t.recargar).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(INTERVALO);
      expect(t.recargar).toHaveBeenCalledTimes(2);
    },
  );

  it('en respaldo recrea el canal en cada tick y cierra el anterior', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    const primero = t.ultimo();
    t.estado(primero, 'CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(INTERVALO);
    expect(t.canales).toHaveLength(2);
    expect(primero.cerrado).toBe(true);
  });

  it('al reconectar (SUBSCRIBED) el respaldo se detiene y se relee', async () => {
    const t = armar();
    t.control.iniciar();
    await asentar();
    t.estado(t.ultimo(), 'CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(INTERVALO);
    t.recargar.mockClear();
    t.estado(t.ultimo(), 'SUBSCRIBED');
    expect(t.conexiones.at(-1)).toBe('en_vivo');
    expect(t.recargar).toHaveBeenCalledTimes(1);
    t.recargar.mockClear();
    await vi.advanceTimersByTimeAsync(INTERVALO * 3);
    expect(t.recargar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si la fábrica falla (sin token, sin red) cae al respaldo', async () => {
    const t = armar();
    t.fabrica.mockRejectedValueOnce(new Error('sin sesión'));
    t.control.iniciar();
    await asentar();
    expect(t.conexiones.at(-1)).toBe('respaldo');
    await vi.advanceTimersByTimeAsync(INTERVALO);
    expect(t.recargar).toHaveBeenCalled();
  });

  it('una relectura que falla no tumba el respaldo', async () => {
    const t = armar();
    t.recargar.mockRejectedValue(new Error('red'));
    t.control.iniciar();
    await asentar();
    t.estado(t.ultimo(), 'CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(INTERVALO * 2);
    expect(t.recargar).toHaveBeenCalledTimes(2);
  });

  describe('segundo plano', () => {
    it('al pasar a segundo plano cierra el canal y detiene el respaldo', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      t.estado(t.ultimo(), 'CHANNEL_ERROR');
      const canal = t.ultimo();
      t.cambiarApp('background');
      expect(canal.cerrado).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      t.recargar.mockClear();
      await vi.advanceTimersByTimeAsync(INTERVALO * 4);
      expect(t.recargar).not.toHaveBeenCalled();
    });

    it('al volver al primer plano relee y reabre el canal', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      t.estado(t.ultimo(), 'SUBSCRIBED');
      t.cambiarApp('background');
      t.recargar.mockClear();
      t.cambiarApp('active');
      await asentar();
      expect(t.recargar).toHaveBeenCalledTimes(1);
      expect(t.canales).toHaveLength(2);
      expect(t.conexiones.at(-1)).toBe('conectando');
      t.estado(t.ultimo(), 'SUBSCRIBED');
      expect(t.conexiones.at(-1)).toBe('en_vivo');
    });

    it('si arranca en segundo plano no abre nada hasta volver', async () => {
      const t = armar('background');
      t.control.iniciar();
      await asentar();
      expect(t.fabrica).not.toHaveBeenCalled();
      t.cambiarApp('active');
      await asentar();
      expect(t.fabrica).toHaveBeenCalledTimes(1);
    });

    it('el CLOSED que provoca cerrar el canal propio no activa el respaldo', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      const canal = t.ultimo();
      t.estado(canal, 'SUBSCRIBED');
      t.cambiarApp('background');
      t.estado(canal, 'CLOSED');
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('sesión renovada', () => {
    it('le da el token nuevo al canal abierto', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      [...t.oyentesSesion][0]('token-nuevo');
      expect(t.ultimo().renovarToken).toHaveBeenCalledWith('token-nuevo');
    });
  });

  describe('limpieza', () => {
    it('detener no deja canal, temporizador ni oyentes', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      t.estado(t.ultimo(), 'CHANNEL_ERROR');
      expect(vi.getTimerCount()).toBe(1);
      const canal = t.ultimo();
      t.control.detener();
      expect(canal.cerrado).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      expect(t.oyentesApp.size).toBe(0);
      expect(t.oyentesSesion.size).toBe(0);
    });

    it('detener mientras el canal aún se está creando lo cierra apenas llega', async () => {
      const t = armar();
      let liberar!: () => void;
      t.fabrica.mockImplementationOnce(
        (servicioId, manejadores) =>
          new Promise((resolver) => {
            liberar = () => {
              const canal: CanalFalso = {
                manejadores,
                servicioId,
                cerrado: false,
                renovarToken: vi.fn(),
                cerrar: vi.fn(() => {
                  canal.cerrado = true;
                }),
              };
              t.canales.push(canal);
              resolver(canal);
            };
          }),
      );
      t.control.iniciar();
      t.control.detener();
      liberar();
      await asentar();
      expect(t.canales[0].cerrado).toBe(true);
    });

    it('tras detener, ni los eventos ni los estados del canal viejo hacen nada', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      const canal = t.ultimo();
      t.control.detener();
      t.recargar.mockClear();
      canal.manejadores.onCambio();
      t.estado(canal, 'CHANNEL_ERROR');
      expect(t.recargar).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('iniciar dos veces no duplica canales ni oyentes', async () => {
      const t = armar();
      t.control.iniciar();
      t.control.iniciar();
      await asentar();
      expect(t.fabrica).toHaveBeenCalledTimes(1);
      expect(t.oyentesApp.size).toBe(1);
    });

    it('se puede iniciar de nuevo después de detener (al volver a enfocar la pantalla)', async () => {
      const t = armar();
      t.control.iniciar();
      await asentar();
      t.control.detener();
      t.control.iniciar();
      await asentar();
      expect(t.fabrica).toHaveBeenCalledTimes(2);
      expect(t.oyentesApp.size).toBe(1);
    });
  });
});
