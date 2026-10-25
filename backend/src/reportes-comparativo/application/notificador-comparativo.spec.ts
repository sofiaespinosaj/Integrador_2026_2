import { describe, expect, it } from 'vitest';
import { notificacionComparativoConfirmado } from '../domain/notificaciones.js';
import { NotificadorComparativo, NotificadorComparativoNulo, notificarSinFallar, type NotificacionComparativaNueva } from './notificador-comparativo.js';

// HU19 · T52 — Guardar una notificación NUNCA debe tumbar la operación que la pidió (confirmar, responder o resolver ya quedaron hechas en la base).
const NUEVA: NotificacionComparativaNueva = { ...notificacionComparativoConfirmado('s1'), userId: 'u1', servicioId: 's1' };

class Guarda extends NotificadorComparativo {
  guardadas: NotificacionComparativaNueva[] = [];
  async notificar(n: NotificacionComparativaNueva): Promise<void> {
    this.guardadas.push(n);
  }
}

class Falla extends NotificadorComparativo {
  async notificar(): Promise<void> {
    throw new Error('la base no responde');
  }
}

describe('notificarSinFallar', () => {
  it('entrega la notificación al puerto', async () => {
    const n = new Guarda();
    await notificarSinFallar(n, NUEVA);
    expect(n.guardadas).toEqual([NUEVA]);
  });

  it('si el puerto falla, NO propaga el error', async () => {
    await expect(notificarSinFallar(new Falla(), NUEVA)).resolves.toBeUndefined();
  });

  it('el notificador nulo no hace nada y no falla', async () => {
    await expect(new NotificadorComparativoNulo().notificar()).resolves.toBeUndefined();
    await expect(notificarSinFallar(new NotificadorComparativoNulo(), NUEVA)).resolves.toBeUndefined();
  });
});
