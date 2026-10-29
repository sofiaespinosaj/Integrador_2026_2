import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { ConfigService } from '@nestjs/config';
import { SupabaseRecordatoriosRepository } from './supabase-recordatorios.repository.js';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

describe('SupabaseRecordatoriosRepository (HU39)', () => {
  let repository: SupabaseRecordatoriosRepository;
  let mockAdminClient: any;
  let mockFrom: any;

  const configMock = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
      if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-service-key';
      throw new Error(`Clave no encontrada: ${key}`);
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    vi.clearAllMocks();

    mockFrom = vi.fn();
    mockAdminClient = {
      from: mockFrom,
    };

    vi.mocked(createClient).mockReturnValue(mockAdminClient as any);

    repository = new SupabaseRecordatoriosRepository(configMock);
  });

  describe('obtenerPreferencia', () => {
    it('lanza un error si la consulta a la base de datos falla (error devuelto por Supabase)', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'Fallo de conexión en PostgreSQL' },
            }),
          }),
        }),
      });

      await expect(repository.obtenerPreferencia('usr-123')).rejects.toThrow(
        'Error consultando preferencia de recordatorios: Fallo de conexión en PostgreSQL',
      );
    });

    it('lanza un error si no encuentra la fila del cliente (data es null)', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: null,
            }),
          }),
        }),
      });

      await expect(repository.obtenerPreferencia('usr-inexistente')).rejects.toThrow(
        'No se encontró el perfil de cliente para el usuario usr-inexistente',
      );
    });

    it('retorna el valor booleano correctamente cuando la fila existe', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { recibir_recordatorios_lavado: false },
              error: null,
            }),
          }),
        }),
      });

      const resultado = await repository.obtenerPreferencia('usr-123');
      expect(resultado).toBe(false);
    });
  });

  describe('actualizarPreferencia', () => {
    it('retorna false si el update afecta 0 filas (cliente no encontrado)', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            error: null,
            count: 0,
          }),
        }),
      });

      const ok = await repository.actualizarPreferencia('usr-123', true);
      expect(ok).toBe(false);
    });

    it('retorna true si el update afecta 1 fila exitosamente', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            error: null,
            count: 1,
          }),
        }),
      });

      const ok = await repository.actualizarPreferencia('usr-123', true);
      expect(ok).toBe(true);
    });
  });
});
