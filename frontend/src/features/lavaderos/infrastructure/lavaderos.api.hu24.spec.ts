import { describe, expect, it, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import {
  actualizarMiLavadero,
  actualizarTipoLavado,
  eliminarTipoLavado,
  getServiciosLavadero,
} from './lavaderos.api';

vi.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: vi.fn().mockResolvedValue('aGVsbG8='),
  EncodingType: { Base64: 'base64' },
}));

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  mensajeDeError: (e: any) => e.message,
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn().mockResolvedValue('fake-access-token'),
  },
}));

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabaseConToken: vi.fn().mockReturnValue({}),
}));

describe('lavaderos.api - HU24 Gestión Operativa y Control Administrativo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Criterio 1: actualizarMiLavadero', () => {
    it('envía los datos actualizados del establecimiento a /lavaderos/mi-lavadero', async () => {
      const mockActualizado = {
        id: 'lav-123',
        nombre: 'AutoSpa Chipre',
        nit: '900.123.456-1',
        telefono: '3129876543',
        horarios: 'Lunes a Domingo: 8:00am - 7:00pm',
        direccion: 'Carrera 12 # 23-45, Chipre',
        latitud: 5.0689,
        longitud: -75.5173,
        fotoUrl: 'https://storage/foto-actualizada.jpg',
        estado: 'activo',
        visibleEnCatalogo: true,
      };

      vi.mocked(api.patch).mockResolvedValueOnce({ data: mockActualizado });

      const input = {
        telefono: '3129876543',
        horarios: 'Lunes a Domingo: 8:00am - 7:00pm',
        direccion: 'Carrera 12 # 23-45, Chipre',
        latitud: 5.0689,
        longitud: -75.5173,
        fotoUrl: 'https://storage/foto-actualizada.jpg',
      };

      const res = await actualizarMiLavadero(input);

      expect(api.patch).toHaveBeenCalledWith('/lavaderos/mi-lavadero', input);
      expect(res.telefono).toBe('3129876543');
      expect(res.direccion).toBe('Carrera 12 # 23-45, Chipre');
      expect(res.latitud).toBe(5.0689);
    });

    it('hace fallback a /lavaderos/:id si /lavaderos/mi-lavadero responde 404', async () => {
      const error404: any = new Error('Not found');
      error404.status = 404;

      vi.mocked(api.patch).mockRejectedValueOnce(error404);
      vi.mocked(api.patch).mockResolvedValueOnce({
        data: { id: 'lav-fallback', telefono: '3001112233' },
      });

      const res = await actualizarMiLavadero({ telefono: '3001112233' }, 'lav-fallback');

      expect(api.patch).toHaveBeenNthCalledWith(1, '/lavaderos/mi-lavadero', { telefono: '3001112233' });
      expect(api.patch).toHaveBeenNthCalledWith(2, '/lavaderos/lav-fallback', { telefono: '3001112233' });
      expect(res.id).toBe('lav-fallback');
    });
  });

  describe('Criterio 2: CRUD de Tipos de Lavado (Actualizar y Eliminar)', () => {
    it('actualiza un tipo de lavado enviando PATCH a /lavaderos/:id/tipos-lavado/:tipoId', async () => {
      const mockActualizado = {
        id: 'tipo-1',
        nombre: 'Lavado Premium Encerado',
        descripcion: 'Incluye aspirado profundo y cera',
        precioBase: 45000,
        duracionMinutos: 60,
        activo: true,
        lavaderoId: 'lav-123',
      };

      vi.mocked(api.patch).mockResolvedValueOnce({ data: mockActualizado });

      const res = await actualizarTipoLavado('lav-123', 'tipo-1', {
        nombre: 'Lavado Premium Encerado',
        descripcion: 'Incluye aspirado profundo y cera',
        precioBase: 45000,
        duracionMinutos: 60,
        activo: true,
      });

      expect(api.patch).toHaveBeenCalledWith('/lavaderos/lav-123/tipos-lavado/tipo-1', {
        nombre: 'Lavado Premium Encerado',
        descripcion: 'Incluye aspirado profundo y cera',
        precioBase: 45000,
        duracionMinutos: 60,
        activo: true,
      });
      expect(res.nombre).toBe('Lavado Premium Encerado');
      expect(res.precioBase).toBe(45000);
    });

    it('elimina un tipo de lavado enviando DELETE a /lavaderos/:id/tipos-lavado/:tipoId', async () => {
      vi.mocked(api.delete).mockResolvedValueOnce({ data: { ok: true } });

      await eliminarTipoLavado('lav-123', 'tipo-1');

      expect(api.delete).toHaveBeenCalledWith('/lavaderos/lav-123/tipos-lavado/tipo-1');
    });
  });

  describe('Criterio 3: getServiciosLavadero (Activos vs. Historial y Privacidad)', () => {
    it('obtiene servicios activos resguardando la privacidad del cliente', async () => {
      const mockServiciosActivos = [
        {
          id: 'serv-001',
          placaVehiculo: 'XYZ-789',
          fechaHora: '2026-10-25T10:00:00Z',
          tipoLavado: { id: 'tipo-1', nombre: 'Lavado Básico' },
          estado: 'lavado_en_proceso',
          precio: 35000,
        },
      ];

      vi.mocked(api.get).mockResolvedValueOnce({ data: mockServiciosActivos });

      const res = await getServiciosLavadero('activos');

      expect(api.get).toHaveBeenCalledWith('/lavaderos/mi-lavadero/servicios', {
        params: { filtro: 'activos' },
      });
      expect(res).toHaveLength(1);
      expect(res[0].placaVehiculo).toBe('XYZ-789');
      expect(res[0].estado).toBe('lavado_en_proceso');
      // Garantizar que NO existe información personal del cliente
      expect((res[0] as any).cliente).toBeUndefined();
      expect((res[0] as any).telefonoCliente).toBeUndefined();
      expect((res[0] as any).correoCliente).toBeUndefined();
    });

    it('obtiene servicios del historial finalizado', async () => {
      const mockServiciosHistorial = [
        {
          id: 'serv-002',
          placaVehiculo: 'ABC-123',
          fechaHora: '2026-10-24T15:00:00Z',
          tipoLavado: { id: 'tipo-2', nombre: 'Premium' },
          estado: 'servicio_finalizado',
          precio: 50000,
        },
      ];

      vi.mocked(api.get).mockResolvedValueOnce({ data: mockServiciosHistorial });

      const res = await getServiciosLavadero('historial');

      expect(api.get).toHaveBeenCalledWith('/lavaderos/mi-lavadero/servicios', {
        params: { filtro: 'historial' },
      });
      expect(res).toHaveLength(1);
      expect(res[0].estado).toBe('servicio_finalizado');
      expect((res[0] as any).cliente).toBeUndefined();
    });
  });
});
