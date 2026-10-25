import { describe, expect, it, vi } from 'vitest';
import { notificacionComparativoConfirmado } from '../domain/notificaciones.js';
import { SupabaseNotificadorComparativo } from './supabase-notificador-comparativo.js';

// HU19 · T53 — Con un cliente de Supabase SIMULADO: ni red ni base.
const NUEVA = { ...notificacionComparativoConfirmado('s1'), userId: 'u1', servicioId: 's1' };

function armar(resultado: { error?: unknown } | Error) {
  const insertadas: unknown[] = [];
  const admin = {
    from: (tabla: string) => ({
      insert: async (fila: unknown) => {
        insertadas.push({ tabla, fila });
        if (resultado instanceof Error) throw resultado;
        return { error: resultado.error ?? null };
      },
    }),
  };
  const logger = { warn: vi.fn() };
  return { n: new SupabaseNotificadorComparativo(admin as never, logger), insertadas, logger };
}

describe('SupabaseNotificadorComparativo', () => {
  it('inserta en «notificaciones» con las columnas de la tabla', async () => {
    const { n, insertadas } = armar({});
    await n.notificar(NUEVA);
    expect(insertadas).toEqual([
      { tabla: 'notificaciones', fila: { user_id: 'u1', servicio_id: 's1', tipo: 'comparativo_confirmado', titulo: NUEVA.titulo, texto: NUEVA.texto, ruta: '/servicios/s1/reporte-final' } },
    ]);
  });

  it('si la base responde con error, NO lanza y registra solo el código', async () => {
    const { n, logger } = armar({ error: { code: '23514', message: 'texto crudo con datos' } });
    await expect(n.notificar(NUEVA)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith('NOTIFICACION_COMPARATIVO_NO_CREADA codigo=23514');
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/texto crudo|u1|s1/);
  });

  it('si la llamada lanza, NO lanza y registra un código genérico', async () => {
    const { n, logger } = armar(new Error('sin red'));
    await expect(n.notificar(NUEVA)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith('NOTIFICACION_COMPARATIVO_NO_CREADA');
  });
});
