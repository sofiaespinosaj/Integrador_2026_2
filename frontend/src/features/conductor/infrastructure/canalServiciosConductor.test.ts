import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => {
  const canal = { on: vi.fn(), subscribe: vi.fn() };
  canal.on.mockReturnValue(canal);
  canal.subscribe.mockReturnValue(canal);
  return {
    canal,
    cliente: {
      realtime: { setAuth: vi.fn(async () => undefined) },
      channel: vi.fn(() => canal),
      removeChannel: vi.fn(async () => 'ok'),
    },
    token: { valor: 'acceso-1' as string | null },
  };
});

vi.mock('@/core/lib/supabase', () => ({ obtenerSupabase: () => supabase.cliente }));
vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: { getAccess: async () => supabase.token.valor },
}));

const { abrirCanalConductor, abrirCanalServiciosConductor } = await import('./canalConductor');

const CONDUCTOR = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('abrirCanalServiciosConductor (HU29)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabase.token.valor = 'acceso-1';
    supabase.canal.on.mockReturnValue(supabase.canal);
    supabase.canal.subscribe.mockReturnValue(supabase.canal);
  });

  it('escucha los cambios de `servicios` filtrados por el conductor_id, con el token del usuario', async () => {
    await abrirCanalServiciosConductor(CONDUCTOR, vi.fn());
    expect(supabase.cliente.realtime.setAuth).toHaveBeenCalledWith('acceso-1');
    expect(supabase.cliente.channel).toHaveBeenCalledWith(`servicios-conductor-${CONDUCTOR}`);
    expect(supabase.canal.on).toHaveBeenCalledTimes(1);
    const [tipo, filtro] = supabase.canal.on.mock.calls[0] as unknown as [string, Record<string, string>];
    expect(tipo).toBe('postgres_changes');
    expect(filtro).toEqual({ event: '*', schema: 'public', table: 'servicios', filter: `conductor_id=eq.${CONDUCTOR}` });
    expect(supabase.canal.subscribe).toHaveBeenCalledTimes(1);
  });

  it('un evento con la dirección dispara la recarga SIN pasar su contenido y sin escribir en la consola', async () => {
    const espias = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const onCambio = vi.fn();
    await abrirCanalServiciosConductor(CONDUCTOR, onCambio);
    const manejador = supabase.canal.on.mock.calls[0][2] as (payload: unknown) => void;

    manejador({ eventType: 'UPDATE', new: { id: 'x', estado: 'cancelado', direccion_recogida: 'Cra 1 # 2-3' }, old: { direccion_recogida: 'Cra 1 # 2-3' } });

    expect(onCambio).toHaveBeenCalledTimes(1);
    expect(onCambio.mock.calls[0]).toEqual([]);
    for (const espia of espias) expect(espia).not.toHaveBeenCalled();
    espias.forEach((e) => e.mockRestore());
  });

  it('cerrar quita el canal', async () => {
    const canal = await abrirCanalServiciosConductor(CONDUCTOR, vi.fn());
    canal.cerrar();
    expect(supabase.cliente.removeChannel).toHaveBeenCalledWith(supabase.canal);
  });

  it('si la autenticación del canal falla, no rompe y el canal se abre igual', async () => {
    supabase.cliente.realtime.setAuth.mockRejectedValueOnce(new Error('token'));
    await expect(abrirCanalServiciosConductor(CONDUCTOR, vi.fn())).resolves.toBeDefined();
    expect(supabase.canal.subscribe).toHaveBeenCalled();
  });

  it('sin token no intenta autenticar el canal', async () => {
    supabase.token.valor = null;
    await abrirCanalServiciosConductor(CONDUCTOR, vi.fn());
    expect(supabase.cliente.realtime.setAuth).not.toHaveBeenCalled();
  });

  it('la fábrica existente no cambia: sigue con conductores y licencias', async () => {
    await abrirCanalConductor('user-1', vi.fn());
    expect(supabase.cliente.channel).toHaveBeenCalledWith('conductor-realtime-user-1');
    const tablas = supabase.canal.on.mock.calls.map((c) => (c[1] as { table: string }).table);
    expect(tablas).toEqual(['conductores', 'licencias_conduccion']);
  });
});
