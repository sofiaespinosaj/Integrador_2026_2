import { describe, expect, it, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import {
  actualizarEstadoLavadero,
  crearLavadero,
  crearTipoLavado,
  getMiLavadero,
  subirFotoLavadero,
} from './lavaderos.api';

const { mockUpload, mockGetPublicUrl } = vi.hoisted(() => ({
  mockUpload: vi.fn().mockResolvedValue({ data: { path: 'locales/foto.jpg' }, error: null }),
  mockGetPublicUrl: vi.fn().mockReturnValue({
    data: { publicUrl: 'https://storage.supabase.co/lavaderos-fotos/locales/foto.jpg' },
  }),
}));

vi.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: vi.fn().mockResolvedValue('aGVsbG8='),
  EncodingType: { Base64: 'base64' },
}));

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
  mensajeDeError: (e: any) => e.message,
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn().mockResolvedValue('fake-access-token'),
  },
}));

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabaseConToken: vi.fn().mockReturnValue({
    storage: {
      from: vi.fn().mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      }),
    },
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }),
    },
    from: vi.fn().mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: {}, error: null }),
        }),
      }),
    }),
  }),
}));

describe('lavaderos.api - HU20 Métodos de Registro y Catálogo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('subirFotoLavadero', () => {
    it('sube la imagen a Supabase Storage y retorna la URL pública permanente', async () => {
      const url = await subirFotoLavadero('file:///local/foto.jpg');
      expect(mockUpload).toHaveBeenCalled();
      expect(mockGetPublicUrl).toHaveBeenCalled();
      expect(url).toBe('https://storage.supabase.co/lavaderos-fotos/locales/foto.jpg');
    });
  });

  describe('crearLavadero', () => {
    it('envía los datos del establecimiento a la API', async () => {
      const mockRes = {
        id: 'lav-nuevo-1',
        nombre: 'AutoSpa Express',
        nit: '901.234.567-8',
        telefono: '3101234567',
        horarios: 'Lunes a Sábado: 8am - 6pm',
        direccion: 'Cra 23 # 62-10',
        latitud: 5.056,
        longitud: -75.489,
        fotoUrl: 'https://storage/foto.jpg',
        estado: 'inactivo',
        visibleEnCatalogo: false,
      };

      vi.mocked(api.post).mockResolvedValueOnce({ data: mockRes });

      const input = {
        nombre: 'AutoSpa Express',
        nit: '901.234.567-8',
        telefono: '3101234567',
        horarios: 'Lunes a Sábado: 8am - 6pm',
        direccion: 'Cra 23 # 62-10',
        latitud: 5.056,
        longitud: -75.489,
        fotoUrl: 'https://storage/foto.jpg',
      };

      const res = await crearLavadero(input);
      expect(api.post).toHaveBeenCalledWith('/lavaderos', input);
      expect(res.id).toBe('lav-nuevo-1');
      expect(res.nombre).toBe('AutoSpa Express');
      expect(res.estado).toBe('inactivo');
    });
  });

  describe('actualizarEstadoLavadero', () => {
    it('actualiza el estado y la visibilidad en catálogo', async () => {
      const mockRes = {
        id: 'lav-1',
        nombre: 'AutoSpa Express',
        estado: 'activo',
        visibleEnCatalogo: true,
      };

      vi.mocked(api.patch).mockResolvedValueOnce({ data: mockRes });

      const res = await actualizarEstadoLavadero('lav-1', {
        estado: 'activo',
        visibleEnCatalogo: true,
      });

      expect(api.patch).toHaveBeenCalledWith('/lavaderos/lav-1/estado', {
        estado: 'activo',
        visibleEnCatalogo: true,
      });
      expect(res.estado).toBe('activo');
      expect(res.visibleEnCatalogo).toBe(true);
    });

    it('actualiza a inactivo y oculto cuando se elige configurar después', async () => {
      const mockRes = {
        id: 'lav-1',
        nombre: 'AutoSpa Express',
        estado: 'inactivo',
        visibleEnCatalogo: false,
      };

      vi.mocked(api.patch).mockResolvedValueOnce({ data: mockRes });

      const res = await actualizarEstadoLavadero('lav-1', {
        estado: 'inactivo',
        visibleEnCatalogo: false,
      });

      expect(api.patch).toHaveBeenCalledWith('/lavaderos/lav-1/estado', {
        estado: 'inactivo',
        visibleEnCatalogo: false,
      });
      expect(res.estado).toBe('inactivo');
      expect(res.visibleEnCatalogo).toBe(false);
    });
  });

  describe('crearTipoLavado', () => {
    it('envía los datos del tipo de lavado a la API vinculados al lavaderoId', async () => {
      const mockRes = {
        id: 'tipo-nuevo-1',
        nombre: 'Básico',
        descripcion: 'Lavado con espuma',
        precioBase: 35000,
        duracionMinutos: 40,
        lavaderoId: 'lav-1',
        activo: true,
      };

      vi.mocked(api.post).mockResolvedValueOnce({ data: mockRes });

      const res = await crearTipoLavado('lav-1', {
        nombre: 'Básico',
        descripcion: 'Lavado con espuma',
        precioBase: 35000,
        duracionMinutos: 40,
        activo: true,
      });

      expect(api.post).toHaveBeenCalledWith('/lavaderos/lav-1/tipos-lavado', {
        nombre: 'Básico',
        descripcion: 'Lavado con espuma',
        precioBase: 35000,
        duracionMinutos: 40,
        activo: true,
      });
      expect(res.id).toBe('tipo-nuevo-1');
      expect(res.nombre).toBe('Básico');
      expect(res.precioBase).toBe(35000);
    });
  });

  describe('getMiLavadero', () => {
    it('obtiene el lavadero del usuario autenticado', async () => {
      const mockRes = {
        id: 'lav-1',
        nombre: 'Mi Lavadero',
        estado: 'activo',
        visibleEnCatalogo: true,
      };

      vi.mocked(api.get).mockResolvedValueOnce({ data: mockRes });

      const res = await getMiLavadero();
      expect(api.get).toHaveBeenCalledWith('/lavaderos/mi-lavadero');
      expect(res?.id).toBe('lav-1');
    });
  });
});
