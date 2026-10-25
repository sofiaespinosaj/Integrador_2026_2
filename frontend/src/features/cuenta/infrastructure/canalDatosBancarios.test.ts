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
      getChannels: vi.fn(() => []),
      removeChannel: vi.fn(async () => 'ok'),
    },
    token: { valor: 'acceso-bancario-1' as string | null },
  };
});

vi.mock('@/core/lib/supabase', () => ({ obtenerSupabase: () => supabase.cliente }));
vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: { getAccess: async () => supabase.token.valor },
}));

const { abrirCanalDatosBancarios } = await import('./canalDatosBancarios');

const USUARIO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('abrirCanalDatosBancarios (HU40)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabase.token.valor = 'acceso-bancario-1';
    supabase.canal.on.mockReturnValue(supabase.canal);
    supabase.canal.subscribe.mockReturnValue(supabase.canal);
  });

  it('abre canal en tiempo real para datos_bancarios autenticado con el token', async () => {
    const onCambio = vi.fn();
    const canal = await abrirCanalDatosBancarios(USUARIO_ID, onCambio);

    expect(supabase.cliente.realtime.setAuth).toHaveBeenCalledWith('acceso-bancario-1');
    expect(supabase.cliente.channel).toHaveBeenCalledWith(`datos-bancarios-${USUARIO_ID}`);
    expect(supabase.canal.on).toHaveBeenCalledTimes(1);

    const [tipo, config] = supabase.canal.on.mock.calls[0] as unknown as [string, Record<string, string>];
    expect(tipo).toBe('postgres_changes');
    expect(config).toEqual({
      event: '*',
      schema: 'public',
      table: 'datos_bancarios',
    });
    expect(supabase.canal.subscribe).toHaveBeenCalledTimes(1);

    // Simular evento entrante de base de datos
    const callback = supabase.canal.on.mock.calls[0][2] as () => void;
    callback();
    expect(onCambio).toHaveBeenCalledTimes(1);

    // Cerrar canal
    canal.cerrar();
    expect(supabase.cliente.removeChannel).toHaveBeenCalledWith(supabase.canal);
  });
});
