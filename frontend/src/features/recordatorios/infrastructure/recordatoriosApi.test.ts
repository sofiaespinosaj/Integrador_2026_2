import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import * as supabaseLib from '@/core/lib/supabase';
import {
  obtenerPreferenciaRecordatorios,
  actualizarPreferenciaRecordatorios,
} from './recordatoriosApi';

const mockedToken = vi.hoisted(() => ({ valor: 'token-123' as string | null }));

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn(async () => mockedToken.valor),
  },
}));

describe('recordatoriosApi (HU39)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedToken.valor = 'token-123';
  });

  it('obtiene la preferencia por defecto si no hay token', async () => {
    mockedToken.valor = null;
    const pref = await obtenerPreferenciaRecordatorios();
    expect(pref).toBe(true);
  });

  it('obtiene la preferencia desde Supabase con token', async () => {
    mockedToken.valor = 'token-123';
    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'usr-123' } } }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { recibir_recordatorios_lavado: false },
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'obtenerSupabaseConToken').mockReturnValue(mockSupabase as any);

    const pref = await obtenerPreferenciaRecordatorios();
    expect(pref).toBe(false);
  });

  it('actualiza la preferencia mediante UPDATE en la tabla clientes', async () => {
    mockedToken.valor = 'token-123';
    const mockUpdate = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });
    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'usr-123' } } }),
      },
      from: vi.fn().mockReturnValue({
        update: mockUpdate,
      }),
    };
    vi.spyOn(supabaseLib, 'obtenerSupabaseConToken').mockReturnValue(mockSupabase as any);

    const ok = await actualizarPreferenciaRecordatorios(false);
    expect(ok).toBe(true);
    expect(mockSupabase.from).toHaveBeenCalledWith('clientes');
    expect(mockUpdate).toHaveBeenCalledWith({ recibir_recordatorios_lavado: false });
  });

  it('usa fallback a la API si la llamada directa a Supabase arroja error', async () => {
    mockedToken.valor = 'token-123';
    const mockUpdate = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: { message: 'RLS error' } }),
    });
    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'usr-123' } } }),
      },
      from: vi.fn().mockReturnValue({
        update: mockUpdate,
      }),
    };
    vi.spyOn(supabaseLib, 'obtenerSupabaseConToken').mockReturnValue(mockSupabase as any);
    vi.mocked(api.patch).mockResolvedValue({ data: { exito: true } } as any);

    const ok = await actualizarPreferenciaRecordatorios(true);
    expect(ok).toBe(true);
    expect(api.patch).toHaveBeenCalledWith('/recordatorios/preferencia', {
      recibir_recordatorios_lavado: true,
    });
  });
});
