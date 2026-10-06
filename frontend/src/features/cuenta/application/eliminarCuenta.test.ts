import { describe, expect, it, vi } from 'vitest';
import { crearEjecutorEliminacion, type FaseEliminacion } from './eliminarCuenta';

const respuesta = (status: number, code?: string, message = 'del servidor') => ({
  response: { status, data: { statusCode: status, message, ...(code ? { code } : {}) } },
});

function preparar(eliminar: () => Promise<{ estado: 'completada'; diditPendiente?: boolean }>) {
  const fases: FaseEliminacion[] = [];
  const api = { eliminar: vi.fn(eliminar) };
  const ejecutar = crearEjecutorEliminacion(api, (f) => fases.push(f), (e) => (e instanceof Error ? 'No se pudo conectar con el servidor' : 'del servidor'));
  return { api, ejecutar, fases };
}

describe('crearEjecutorEliminacion', () => {
  it('éxito: pasa por «enviando» y termina «completada» con diditPendiente', async () => {
    const { ejecutar, fases } = preparar(async () => ({ estado: 'completada', diditPendiente: false }));
    await expect(ejecutar()).resolves.toEqual({ fase: 'completada', diditPendiente: false });
    expect(fases).toEqual([{ fase: 'enviando' }, { fase: 'completada', diditPendiente: false }]);
  });

  it('si el servidor dice que Didit está pendiente (o no lo dice), se asume pendiente: nunca se afirma un borrado sin confirmar', async () => {
    const a = preparar(async () => ({ estado: 'completada', diditPendiente: true }));
    expect(await a.ejecutar()).toMatchObject({ diditPendiente: true });
    const b = preparar(async () => ({ estado: 'completada' }));
    expect(await b.ejecutar()).toMatchObject({ diditPendiente: true });
  });

  it('DOBLE TOQUE: mientras hay una llamada en curso, la segunda no envía nada (una sola eliminación)', async () => {
    let terminar!: (v: { estado: 'completada'; diditPendiente: boolean }) => void;
    const { api, ejecutar } = preparar(() => new Promise((res) => (terminar = res)));
    const primero = ejecutar();
    const segundo = await ejecutar();
    expect(segundo).toEqual({ fase: 'enviando' });
    expect(api.eliminar).toHaveBeenCalledTimes(1);
    terminar({ estado: 'completada', diditPendiente: false });
    await expect(primero).resolves.toMatchObject({ fase: 'completada' });
  });

  it.each([
    ['SERVICIO_EN_CURSO', 'bloqueo'],
    ['SERVICIOS_SOLICITADOS', 'bloqueo'],
    ['PAGO_PENDIENTE', 'bloqueo'],
  ])('409 %s → error de bloqueo, sin cerrar sesión', async (codigo, tipo) => {
    const { ejecutar } = preparar(async () => {
      throw respuesta(409, codigo);
    });
    const r = await ejecutar();
    expect(r).toMatchObject({ fase: 'error', error: { tipo, codigo } });
  });

  it('500 ELIMINACION_FALLIDA → fallida, y el reintento vuelve a llamar y puede terminar bien', async () => {
    let intento = 0;
    const { api, ejecutar, fases } = preparar(async () => {
      intento++;
      if (intento === 1) throw respuesta(500, 'ELIMINACION_FALLIDA');
      return { estado: 'completada', diditPendiente: false };
    });
    expect(await ejecutar()).toMatchObject({ fase: 'error', error: { tipo: 'fallida' } });
    expect(await ejecutar()).toMatchObject({ fase: 'completada' });
    expect(api.eliminar).toHaveBeenCalledTimes(2);
    expect(fases.map((f) => f.fase)).toEqual(['enviando', 'error', 'enviando', 'completada']);
  });

  it('sin red → sinConexion con el mensaje de conexión, y se puede reintentar', async () => {
    let intento = 0;
    const { ejecutar } = preparar(async () => {
      intento++;
      if (intento === 1) throw new Error('Network Error');
      return { estado: 'completada', diditPendiente: false };
    });
    expect(await ejecutar()).toEqual({
      fase: 'error',
      error: { tipo: 'sinConexion', mensaje: 'No se pudo conectar con el servidor' },
    });
    expect(await ejecutar()).toMatchObject({ fase: 'completada' });
  });

  it('después de un error ya no queda «en curso»: el siguiente toque sí envía', async () => {
    const { api, ejecutar } = preparar(async () => {
      throw respuesta(503, 'ELIMINACION_NO_DISPONIBLE');
    });
    await ejecutar();
    await ejecutar();
    expect(api.eliminar).toHaveBeenCalledTimes(2);
  });
});
