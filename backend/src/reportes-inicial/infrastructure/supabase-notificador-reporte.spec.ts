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

// La bandeja: listar las del usuario (más nuevas primero) y marcar una leída (solo si es suya). Con un cliente falso que registra la consulta.
describe('SupabaseNotificadorReporte · bandeja', () => {
  function armarBandeja(respuestas: { listar?: unknown; listarError?: unknown; marcar?: unknown; marcarError?: unknown } = {}) {
    const consultas: unknown[] = [];
    const consulta = (op: string) => {
      const c: Record<string, unknown> = { op, filtros: [] as unknown[] };
      consultas.push(c);
      const cadena: Record<string, (...a: unknown[]) => unknown> = {
        select: (cols: unknown) => ((c.select = cols), cadena),
        eq: (col: unknown, val: unknown) => ((c.filtros as unknown[]).push([col, val]), cadena),
        order: (col: unknown, o: unknown) => ((c.order = [col, o]), cadena),
        limit: async (n: unknown) => ((c.limit = n), { data: respuestas.listar ?? [], error: respuestas.listarError ?? null }),
      };
      return cadena;
    };
    const cliente = {
      from: () => ({
        select: (cols: unknown) => (consulta('select').select as (c: unknown) => unknown)(cols),
        update: (valores: unknown) => {
          consulta('update');
          (consultas.at(-1) as Record<string, unknown>).valores = valores;
          return {
            eq: (a: unknown, b: unknown) => ({
              eq: (x: unknown, y: unknown) => ({
                select: async () => {
                  (consultas.at(-1) as Record<string, unknown>).filtros = [[a, b], [x, y]];
                  return { data: respuestas.marcar ?? [], error: respuestas.marcarError ?? null };
                },
              }),
            }),
          };
        },
      }),
    };
    const registros: string[] = [];
    return { bandeja: new SupabaseNotificadorReporte(cliente as never, { warn: (m: string) => void registros.push(m) }), consultas, registros };
  }

  it('listar: las del usuario, más nuevas primero, con tope, y las traduce a la forma de la app', async () => {
    const { bandeja, consultas } = armarBandeja({
      listar: [{ id: 'n1', servicio_id: 's1', tipo: 'reporte_enviado', titulo: 'T', texto: 'X', ruta: '/servicios/s1/reporte', leida_at: null, created_at: '2026-10-18T10:00:00Z' }],
    });
    expect(await bandeja.listar('u-cli', 50)).toEqual([
      { id: 'n1', servicioId: 's1', tipo: 'reporte_enviado', titulo: 'T', texto: 'X', ruta: '/servicios/s1/reporte', leida: false, creadaAt: '2026-10-18T10:00:00Z' },
    ]);
    expect(consultas[0]).toMatchObject({ op: 'select', filtros: [['user_id', 'u-cli']], order: ['created_at', { ascending: false }], limit: 50 });
  });

  it('listar con error (por ejemplo, sin la migración E) → lista vacía y un código en el registro', async () => {
    const { bandeja, registros } = armarBandeja({ listarError: { code: '42P01' } });
    expect(await bandeja.listar('u-cli', 50)).toEqual([]);
    expect(registros).toEqual(['NOTIFICACIONES_NO_LEIDAS codigo=42P01']);
  });

  it('marcarLeida: solo la del usuario (id y user_id) y la hora la pone la base; true si existía', async () => {
    const { bandeja, consultas } = armarBandeja({ marcar: [{ id: 'n1' }] });
    expect(await bandeja.marcarLeida('u-cli', 'n1')).toBe(true);
    expect(consultas[0]).toMatchObject({ op: 'update', valores: { leida_at: 'now' }, filtros: [['id', 'n1'], ['user_id', 'u-cli']] });
  });

  it('marcarLeida de una ajena o inexistente → false', async () => {
    const { bandeja } = armarBandeja({ marcar: [] });
    expect(await bandeja.marcarLeida('u-cli', 'n1')).toBe(false);
  });
});
