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

const { abrirCanalServicio } = await import('./canalServicio');

const SERVICIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('abrirCanalServicio', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabase.token.valor = 'acceso-1';
    supabase.canal.on.mockReturnValue(supabase.canal);
    supabase.canal.subscribe.mockReturnValue(supabase.canal);
  });

  it('autentica el canal con el access token ANTES de suscribir', async () => {
    const orden: string[] = [];
    supabase.cliente.realtime.setAuth.mockImplementation(async () => void orden.push('setAuth'));
    supabase.canal.subscribe.mockImplementation(() => (orden.push('subscribe'), supabase.canal));
    await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado: vi.fn() });
    expect(supabase.cliente.realtime.setAuth).toHaveBeenCalledWith('acceso-1');
    expect(orden).toEqual(['setAuth', 'subscribe']);
  });

  it('suscribe a los UPDATE de public.servicios filtrados por el id', async () => {
    await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado: vi.fn() });
    expect(supabase.cliente.channel).toHaveBeenCalledWith(`servicio-${SERVICIO}`);
    expect(supabase.canal.on).toHaveBeenCalledWith(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'servicios', filter: `id=eq.${SERVICIO}` },
      expect.any(Function),
    );
  });

  it('el evento solo dispara onCambio y NO se lee ni se pasa (trae la dirección)', async () => {
    const onCambio = vi.fn();
    await abrirCanalServicio(SERVICIO, { onCambio, onEstado: vi.fn() });
    const alEvento = supabase.canal.on.mock.calls[0][2] as (carga: unknown) => void;
    alEvento({ new: { direccion_recogida: 'cra 5 # 8-22' }, old: {} });
    expect(onCambio).toHaveBeenCalledTimes(1);
    expect(onCambio).toHaveBeenCalledWith();
  });

  it.each(['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])('reenvía el estado %s', async (estado) => {
    const onEstado = vi.fn();
    await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado });
    (supabase.canal.subscribe.mock.calls[0][0] as (e: string) => void)(estado);
    expect(onEstado).toHaveBeenCalledWith(estado);
  });

  it('ignora un estado que no conoce', async () => {
    const onEstado = vi.fn();
    await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado });
    (supabase.canal.subscribe.mock.calls[0][0] as (e: string) => void)('OTRO');
    expect(onEstado).not.toHaveBeenCalled();
  });

  it('renovarToken le da el token nuevo al canal en vivo', async () => {
    const canal = await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado: vi.fn() });
    canal.renovarToken('acceso-2');
    expect(supabase.cliente.realtime.setAuth).toHaveBeenLastCalledWith('acceso-2');
  });

  it('cerrar quita el canal', async () => {
    const canal = await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado: vi.fn() });
    canal.cerrar();
    expect(supabase.cliente.removeChannel).toHaveBeenCalledWith(supabase.canal);
  });

  it('sin token guardado no autentica (el canal fallará y el respaldo se encarga)', async () => {
    supabase.token.valor = null;
    await abrirCanalServicio(SERVICIO, { onCambio: vi.fn(), onEstado: vi.fn() });
    expect(supabase.cliente.realtime.setAuth).not.toHaveBeenCalled();
  });
});
