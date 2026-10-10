import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificadorCancelacionRegistro } from './notificador-cancelacion-registro.js';

describe('NotificadorCancelacionRegistro (HU29: solo registra el evento; el push es de la HU23)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('registra el evento con los ids del servicio y del conductor', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await new NotificadorCancelacionRegistro().servicioCancelado({ servicioId: 's-1', conductorId: 'c-1' });
    expect(log).toHaveBeenCalledTimes(1);
    const texto = String(log.mock.calls[0][0]);
    expect(texto).toContain('s-1');
    expect(texto).toContain('c-1');
  });

  it('nunca registra dirección, nombre, correo ni teléfono, aunque el evento los traiga', async () => {
    const mensajes: string[] = [];
    for (const nivel of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, nivel).mockImplementation((m: unknown) => {
        mensajes.push(String(m));
      });
    }
    const conIntrusos = {
      servicioId: 's-1',
      conductorId: 'c-1',
      direccion: 'Calle 12 # 3-45',
      nombre: 'Ana Pérez',
      correo: 'ana@example.com',
      telefono: '3001234567',
    };
    await new NotificadorCancelacionRegistro().servicioCancelado(conIntrusos);
    const todo = mensajes.join(' ');
    for (const dato of ['Calle 12', 'Ana', 'ana@example.com', '3001234567']) expect(todo).not.toContain(dato);
  });

  it('no lanza aunque el registro falle: avisar al conductor no debe deshacer una cancelación', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {
      throw new Error('el registro falló');
    });
    await expect(
      new NotificadorCancelacionRegistro().servicioCancelado({ servicioId: 's-1', conductorId: 'c-1' }),
    ).resolves.toBeUndefined();
  });
});
