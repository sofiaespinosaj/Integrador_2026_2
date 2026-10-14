import { describe, expect, it, vi } from 'vitest';
import { crearEjecutorAccion, type FaseAccion } from './accionCuenta';

const respuesta = (status: number, code?: string, message = 'del servidor') => ({
  response: { status, data: { statusCode: status, message, ...(code ? { code } : {}) } },
});

function preparar<T>(accion: () => Promise<T>) {
  const fases: FaseAccion<T>[] = [];
  const llamada = vi.fn(accion);
  const ejecutar = crearEjecutorAccion(llamada, (f) => fases.push(f), (e) => (e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'No se pudo conectar con el servidor');
  return { llamada, ejecutar, fases };
}

describe('crearEjecutorAccion (revocar, aceptar de nuevo, reactivar)', () => {
  it('éxito: pasa por «enviando» y termina «completada» con el resultado', async () => {
    const { ejecutar, fases } = preparar(async () => ({ estado: 'desactivada' as const, diditPendiente: false }));
    await expect(ejecutar()).resolves.toEqual({ fase: 'completada', resultado: { estado: 'desactivada', diditPendiente: false } });
    expect(fases.map((f) => f.fase)).toEqual(['enviando', 'completada']);
  });

  it('DOBLE TOQUE: mientras hay una llamada en curso, la segunda no envía nada', async () => {
    let terminar!: (v: { ok: true }) => void;
    const { llamada, ejecutar } = preparar(() => new Promise<{ ok: true }>((res) => (terminar = res)));
    const primero = ejecutar();
    expect(await ejecutar()).toEqual({ fase: 'enviando' });
    expect(llamada).toHaveBeenCalledTimes(1);
    terminar({ ok: true });
    await expect(primero).resolves.toMatchObject({ fase: 'completada' });
  });

  it.each(['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'])('409 %s al revocar → error de bloqueo', async (codigo) => {
    const { ejecutar } = preparar(async () => {
      throw respuesta(409, codigo);
    });
    expect(await ejecutar()).toMatchObject({ fase: 'error', error: { tipo: 'bloqueo', codigo } });
  });

  it('un 409 REACTIVACION_INCOMPLETA o un 403 REACEPTACION_BIOMETRICA_PENDIENTE se muestran con el mensaje del servidor', async () => {
    const a = preparar(async () => {
      throw respuesta(409, 'REACTIVACION_INCOMPLETA', 'Verifica tu identidad para reactivar tu cuenta');
    });
    expect(await a.ejecutar()).toEqual({ fase: 'error', error: { tipo: 'otro', mensaje: 'Verifica tu identidad para reactivar tu cuenta' } });
    const b = preparar(async () => {
      throw respuesta(403, 'REACEPTACION_BIOMETRICA_PENDIENTE', 'Acepta de nuevo la autorización biométrica para continuar');
    });
    expect(await b.ejecutar()).toMatchObject({ fase: 'error', error: { tipo: 'otro' } });
  });

  it('409 VERSION_NO_VIGENTE (la autorización cambió mientras la leía) → mensaje del servidor, sin registrar nada', async () => {
    const { ejecutar } = preparar(async () => {
      throw respuesta(409, 'VERSION_NO_VIGENTE', 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala');
    });
    expect(await ejecutar()).toMatchObject({ fase: 'error', error: { mensaje: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala' } });
  });

  it('sin red → sinConexion, y después de un error se puede volver a llamar', async () => {
    let intento = 0;
    const { llamada, ejecutar } = preparar(async () => {
      intento++;
      if (intento === 1) throw new Error('Network Error');
      return { ok: true as const };
    });
    expect(await ejecutar()).toEqual({ fase: 'error', error: { tipo: 'sinConexion', mensaje: 'No se pudo conectar con el servidor' } });
    expect(await ejecutar()).toMatchObject({ fase: 'completada' });
    expect(llamada).toHaveBeenCalledTimes(2);
  });
});
