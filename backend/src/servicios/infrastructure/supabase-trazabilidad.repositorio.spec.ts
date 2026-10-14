import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { SupabaseTrazabilidadRepositorio } from './supabase-trazabilidad.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

type Resp = { data: unknown; error: { code?: string } | null };

// Cada from(tabla).select().eq()… encadena y maybeSingle()/await resuelven la respuesta de esa tabla.
function simular(servicio: Resp, historial: Resp) {
  const llamadas: { tabla: string; select?: string; eqs: [string, unknown][] }[] = [];
  const from = vi.fn((tabla: string) => {
    const llamada = { tabla, select: undefined as string | undefined, eqs: [] as [string, unknown][] };
    llamadas.push(llamada);
    const resp = tabla === 'servicios' ? servicio : historial;
    // eq() devuelve una promesa real (con eq y maybeSingle encima) para que `await` funcione sin un objeto «thenable».
    const cadena = (): unknown =>
      Object.assign(Promise.resolve(resp), {
        eq: (k: string, v: unknown) => (llamada.eqs.push([k, v]), cadena()),
        maybeSingle: () => Promise.resolve(resp),
      });
    const inicio = {
      select: (c: string) => ((llamada.select = c), cadena()),
    };
    return inicio;
  });
  vi.mocked(createClient).mockReturnValue({ from } as never);
  const config = { getOrThrow: () => 'x' } as unknown as ConfigService;
  return { repo: new SupabaseTrazabilidadRepositorio(config), llamadas };
}

describe('SupabaseTrazabilidadRepositorio', () => {
  it('lee solo las columnas necesarias y filtra por servicio y por cliente', async () => {
    const { repo, llamadas } = simular(
      { data: { estado: 'conductor_asignado' }, error: null },
      { data: [{ id: 'h1', estado: 'solicitado', created_at: '2026-10-07T14:00:00+00:00' }], error: null },
    );
    const r = await repo.leerDelCliente('srv-1', 'cli-1');
    expect(r).toEqual({
      estado: 'conductor_asignado',
      eventos: [{ id: 'h1', estado: 'solicitado', createdAt: '2026-10-07T14:00:00+00:00' }],
    });
    expect(llamadas[0]).toMatchObject({ tabla: 'servicios', select: 'estado', eqs: [['id', 'srv-1'], ['cliente_id', 'cli-1']] });
    expect(llamadas[1]).toMatchObject({ tabla: 'historial_estados', select: 'id, estado, created_at', eqs: [['servicio_id', 'srv-1']] });
  });

  it('ajeno o inexistente → null y no lee el historial', async () => {
    const { repo, llamadas } = simular({ data: null, error: null }, { data: [], error: null });
    expect(await repo.leerDelCliente('srv-1', 'cli-x')).toBeNull();
    expect(llamadas.map((l) => l.tabla)).toEqual(['servicios']);
  });

  it('descarta las filas con un estado que el enum no conoce', async () => {
    const { repo } = simular(
      { data: { estado: 'solicitado' }, error: null },
      { data: [{ id: 'h1', estado: 'raro', created_at: '2026-10-07T14:00:00Z' }], error: null },
    );
    expect((await repo.leerDelCliente('s', 'c'))?.eventos).toEqual([]);
  });

  it('un error de la base lanza solo el código, sin datos', async () => {
    const { repo } = simular({ data: null, error: { code: '57014' } }, { data: [], error: null });
    await expect(repo.leerDelCliente('s', 'c')).rejects.toThrow('No se pudo leer el servicio (57014)');
    const otro = simular({ data: { estado: 'solicitado' }, error: null }, { data: null, error: { code: 'XX000' } });
    await expect(otro.repo.leerDelCliente('s', 'c')).rejects.toThrow('No se pudo leer el historial (XX000)');
  });

  describe('leerParaAdmin', () => {
    it('lee el servicio por id (sin filtrar por cliente) y el historial con actor, rol y motivo', async () => {
      const { repo, llamadas } = simular(
        { data: { estado: 'en_lavadero' }, error: null },
        {
          data: [{ id: 'h1', estado: 'solicitado', created_at: '2026-10-07T14:00:00+00:00', actor: 'u1', rol: 'admin', motivo: 'Prueba de motivo' }],
          error: null,
        },
      );
      const r = await repo.leerParaAdmin('srv-1');
      expect(r).toEqual({
        estado: 'en_lavadero',
        eventos: [{ id: 'h1', estado: 'solicitado', createdAt: '2026-10-07T14:00:00+00:00', actor: 'u1', rol: 'admin', motivo: 'Prueba de motivo' }],
      });
      expect(llamadas[0]).toMatchObject({ tabla: 'servicios', select: 'estado', eqs: [['id', 'srv-1']] });
      expect(llamadas[1]).toMatchObject({ tabla: 'historial_estados', select: 'id, estado, created_at, actor, rol, motivo', eqs: [['servicio_id', 'srv-1']] });
    });

    it('nunca pide columnas del conductor ni datos personales', async () => {
      const { repo, llamadas } = simular({ data: { estado: 'solicitado' }, error: null }, { data: [], error: null });
      await repo.leerParaAdmin('srv-1');
      for (const l of llamadas) expect(l.select).not.toMatch(/cedula|telefono|licencia|conductor|direccion/i);
    });

    it('inexistente → null y no lee el historial', async () => {
      const { repo, llamadas } = simular({ data: null, error: null }, { data: [], error: null });
      expect(await repo.leerParaAdmin('srv-x')).toBeNull();
      expect(llamadas.map((l) => l.tabla)).toEqual(['servicios']);
    });

    it('actor, rol y motivo ausentes quedan en null; un estado desconocido se descarta', async () => {
      const { repo } = simular(
        { data: { estado: 'solicitado' }, error: null },
        {
          data: [
            { id: 'h1', estado: 'solicitado', created_at: '2026-10-07T14:00:00Z' },
            { id: 'h2', estado: 'raro', created_at: '2026-10-07T14:00:00Z' },
          ],
          error: null,
        },
      );
      expect((await repo.leerParaAdmin('s'))?.eventos).toEqual([
        { id: 'h1', estado: 'solicitado', createdAt: '2026-10-07T14:00:00Z', actor: null, rol: null, motivo: null },
      ]);
    });

    it('un error de la base lanza solo el código', async () => {
      const { repo } = simular({ data: null, error: { code: '57014' } }, { data: [], error: null });
      await expect(repo.leerParaAdmin('s')).rejects.toThrow('No se pudo leer el servicio (57014)');
      const otro = simular({ data: { estado: 'solicitado' }, error: null }, { data: null, error: { code: 'XX000' } });
      await expect(otro.repo.leerParaAdmin('s')).rejects.toThrow('No se pudo leer el historial (XX000)');
    });
  });
});
