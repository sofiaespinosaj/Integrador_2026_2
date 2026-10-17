import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SupabaseNotificadorReporte } from './supabase-notificador-reporte.js';

// HU15 · D13 · RH15-81 — El adaptador que guarda la notificación (tabla de la migración E) con la llave de servicio. Si falla, NO tumba el envío ni la respuesta:
// registra un código, sin datos.
const NUEVA = { userId: 'u-cli', servicioId: 's1', tipo: 'reporte_enviado' as const, titulo: 'T', texto: 'X', ruta: '/servicios/s1/reporte' };

function armar(error: { code: string; message: string } | null = null, lanza = false) {
  const inserciones: Array<{ tabla: string; fila: unknown }> = [];
  const cliente = {
    from: (tabla: string) => ({
      insert: async (fila: unknown) => {
        if (lanza) throw new Error('red caída con datos secretos');
        inserciones.push({ tabla, fila });
        return { error };
      },
    }),
  };
  const registros: string[] = [];
  const notificador = new SupabaseNotificadorReporte(cliente as never, { warn: (m: string) => void registros.push(m) });
  return { notificador, inserciones, registros };
}

describe('SupabaseNotificadorReporte', () => {
  it('inserta en «notificaciones» con las columnas de la tabla (leida_at y created_at los pone la base)', async () => {
    const { notificador, inserciones } = armar();
    await notificador.notificar(NUEVA);
    expect(inserciones).toEqual([
      { tabla: 'notificaciones', fila: { user_id: 'u-cli', servicio_id: 's1', tipo: 'reporte_enviado', titulo: 'T', texto: 'X', ruta: '/servicios/s1/reporte' } },
    ]);
  });

  it('si la base responde con error, no lanza: registra NOTIFICACION_NO_CREADA con el código y nada más', async () => {
    const { notificador, registros } = armar({ code: '42P01', message: 'relation "notificaciones" does not exist' });
    await expect(notificador.notificar(NUEVA)).resolves.toBeUndefined();
    expect(registros).toEqual(['NOTIFICACION_NO_CREADA codigo=42P01']);
  });

  it('si la llamada lanza, tampoco: registra el código sin el mensaje del error', async () => {
    const { notificador, registros } = armar(null, true);
    await expect(notificador.notificar(NUEVA)).resolves.toBeUndefined();
    expect(registros).toEqual(['NOTIFICACION_NO_CREADA']);
    expect(registros.join(' ')).not.toMatch(/secret|u-cli|s1/);
  });

  it('contrato de fuente: el registro nunca lleva ids ni textos de la notificación', () => {
    const codigo = readFileSync(join(import.meta.dirname, 'supabase-notificador-reporte.ts'), 'utf8');
    expect(codigo).not.toMatch(/warn\([^)]*(userId|servicioId|texto|titulo|message)/);
  });
});
