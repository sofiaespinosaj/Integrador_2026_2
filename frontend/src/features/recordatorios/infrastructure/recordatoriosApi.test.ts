import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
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

  describe('obtenerPreferenciaRecordatorios', () => {
    it('lanza un error si no hay sesión activa', async () => {
      mockedToken.valor = null;
      await expect(obtenerPreferenciaRecordatorios()).rejects.toThrow('No hay sesión activa');
    });

    it('obtiene la preferencia directamente desde el endpoint del backend', async () => {
      vi.mocked(api.get).mockResolvedValue({
        data: { recibir_recordatorios_lavado: false },
      } as any);

      const pref = await obtenerPreferenciaRecordatorios();
      expect(pref).toBe(false);
      expect(api.get).toHaveBeenCalledWith('/recordatorios/preferencia');
    });

    it('lanza error si la llamada de red falla en lugar de retornar un true falso', async () => {
      vi.mocked(api.get).mockRejectedValue(new Error('Network error'));

      await expect(obtenerPreferenciaRecordatorios()).rejects.toThrow('Network error');
    });

    it('lanza error si la respuesta del backend no contiene la propiedad requerida', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: {} } as any);

      await expect(obtenerPreferenciaRecordatorios()).rejects.toThrow(
        'Respuesta inválida al consultar preferencia de recordatorios',
      );
    });
  });

  describe('actualizarPreferenciaRecordatorios', () => {
    it('lanza error si no hay sesión activa', async () => {
      mockedToken.valor = null;
      await expect(actualizarPreferenciaRecordatorios(false)).rejects.toThrow('No hay sesión activa');
    });

    it('actualiza la preferencia mediante PATCH /recordatorios/preferencia y retorna true al tener éxito', async () => {
      vi.mocked(api.patch).mockResolvedValue({
        data: { exito: true, recibir_recordatorios_lavado: false },
      } as any);

      const ok = await actualizarPreferenciaRecordatorios(false);
      expect(ok).toBe(true);
      expect(api.patch).toHaveBeenCalledWith('/recordatorios/preferencia', {
        recibir_recordatorios_lavado: false,
      });
    });

    it('lanza error si el backend indica exito: false (ej. 0 filas afectadas)', async () => {
      vi.mocked(api.patch).mockResolvedValue({
        data: { exito: false },
      } as any);

      await expect(actualizarPreferenciaRecordatorios(true)).rejects.toThrow(
        'No se pudo actualizar la preferencia de recordatorios',
      );
    });

    it('lanza error si la llamada HTTP falla', async () => {
      vi.mocked(api.patch).mockRejectedValue(new Error('Server 500 error'));

      await expect(actualizarPreferenciaRecordatorios(true)).rejects.toThrow('Server 500 error');
    });
  });
});
