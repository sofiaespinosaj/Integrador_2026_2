import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api, refrescarSesion } from '@/core/api/client';
import {
  registrarLlegadaLavadero,
  iniciarLavadoServicio,
  registrarEvidenciaAdicional,
  finalizarLavadoServicio,
  consultarEvidenciasLavado,
  optimizarEvidencia,
  leerArchivoComoArrayBuffer,
  subirEvidenciaLavadero,
  capturarFotoEvidencia,
  seleccionarFotoEvidencia,
  capturarVideoEvidencia,
  seleccionarVideoEvidencia,
  obtenerMensajeErrorApi,
} from './conductor-lavadero.api';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';

vi.mock('@/core/api/client', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
  },
  refrescarSesion: vi.fn(),
}));

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabaseConToken: vi.fn(),
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: { getAccess: vi.fn() },
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  launchImageLibraryAsync: vi.fn(),
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
}));

vi.mock('expo-image-manipulator', () => ({
  manipulateAsync: vi.fn(),
  SaveFormat: {
    JPEG: 'jpeg',
  },
}));

vi.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: vi.fn(),
  EncodingType: {
    Base64: 'base64',
  },
}));

describe('conductor-lavadero.api', () => {
  beforeEach(() => {
    vi.mocked(tokenStorage.getAccess).mockResolvedValue('token-conductor');
    vi.clearAllMocks();
  });

  describe('endpoints API REST', () => {
    it('registrarLlegadaLavadero envía POST a /servicios/:id/llegada-lavadero', async () => {
      vi.mocked(api.post).mockResolvedValue({
        data: {
          resultado: 'cambiado',
          estado: 'en_lavadero',
        },
      });

      const res = await registrarLlegadaLavadero('srv-456');

      expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/llegada-lavadero');
      expect(res).toEqual({
        resultado: 'cambiado',
        estado: 'en_lavadero',
      });
    });

    it('iniciarLavadoServicio envía POST a /servicios/:id/iniciar-lavado con las evidencias', async () => {
      vi.mocked(api.post).mockResolvedValue({
        data: {
          resultado: 'cambiado',
          estado: 'lavado_en_proceso',
          evidenciasRegistradas: 1,
        },
      });

      const evidencias = [
        {
          archivoPath: 'servicios/srv-456/foto1.jpg',
          tipo: 'foto' as const,
          nota: 'Vehículo en bahía 1',
        },
      ];

      const res = await iniciarLavadoServicio('srv-456', evidencias);

      expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/iniciar-lavado', {
        evidencias: [
          {
            archivoPath: 'servicios/srv-456/foto1.jpg',
            tipo: 'foto',
            nota: 'Vehículo en bahía 1',
          },
        ],
      });
      expect(res).toEqual({
        resultado: 'cambiado',
        estado: 'lavado_en_proceso',
        evidenciasRegistradas: 1,
      });
    });

    it('registrarEvidenciaAdicional envía POST a /servicios/:id/evidencia-adicional', async () => {
      const mockEvidencia = {
        id: 'ev-1',
        servicioId: 'srv-456',
        tipo: 'video',
        archivoPath: 'servicios/srv-456/video1.mp4',
        urlFirmada: 'https://storage.supabase.co/bucket/video1.mp4',
        nota: 'Lavado de llantas',
        subidoPor: 'user-1',
        publicado: true,
      };

      vi.mocked(api.post).mockResolvedValue({
        data: {
          resultado: 'registrado',
          evidencia: mockEvidencia,
        },
      });

      const res = await registrarEvidenciaAdicional('srv-456', {
        archivoPath: 'servicios/srv-456/video1.mp4',
        tipo: 'video',
        nota: 'Lavado de llantas',
      });

      expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/evidencia-adicional', {
        archivoPath: 'servicios/srv-456/video1.mp4',
        tipo: 'video',
        nota: 'Lavado de llantas',
      });
      expect(res.resultado).toBe('registrado');
      expect(res.evidencia.id).toBe('ev-1');
    });

    it('finalizarLavadoServicio envía POST a /servicios/:id/finalizar-lavado', async () => {
      vi.mocked(api.post).mockResolvedValue({
        data: {
          resultado: 'cambiado',
          estado: 'lavado_terminado',
        },
      });

      const res = await finalizarLavadoServicio('srv-456', {
        archivoPath: 'servicios/srv-456/final.jpg',
        tipo: 'foto',
        nota: 'Vehículo terminado',
      });

      expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/finalizar-lavado', {
        archivoPath: 'servicios/srv-456/final.jpg',
        tipo: 'foto',
        nota: 'Vehículo terminado',
      });
      expect(res).toEqual({
        resultado: 'cambiado',
        estado: 'lavado_terminado',
      });
    });

    it('finalizarLavadoServicio formatea el mensaje de error y lo relanza si la API responde con fallo', async () => {
      const errorMock = {
        response: { data: { message: 'Error de validación DTO', statusCode: 400 } },
      };
      vi.mocked(api.post).mockRejectedValueOnce(errorMock);

      await expect(
        finalizarLavadoServicio('srv-456', {
          archivoPath: 'servicios/srv-456/final.jpg',
          tipo: 'foto',
        }),
      ).rejects.toThrow('Error de validación DTO');
    });

    it('obtenerMensajeErrorApi extrae el mensaje de Axios, Error nativo o usa el fallback', () => {
      expect(
        obtenerMensajeErrorApi(
          { response: { data: { message: ['Error 1', 'Error 2'] } } },
          'Fallback',
        ),
      ).toBe('Error 1, Error 2');

      expect(
        obtenerMensajeErrorApi(
          { response: { data: { message: 'Error simple' } } },
          'Fallback',
        ),
      ).toBe('Error simple');

      expect(obtenerMensajeErrorApi(new Error('Fallo de red'), 'Fallback')).toBe('Fallo de red');
      expect(obtenerMensajeErrorApi(null, 'Fallback')).toBe('Fallback');
    });

    it('consultarEvidenciasLavado envía GET a /servicios/:id/evidencias', async () => {
      const lista = [
        {
          id: 'ev-1',
          servicioId: 'srv-456',
          tipo: 'foto',
          archivoPath: 'servicios/srv-456/foto.jpg',
          urlFirmada: 'https://storage.supabase.co/foto.jpg',
          nota: 'Foto inicial',
          subidoPor: 'user-1',
          publicado: true,
        },
      ];

      vi.mocked(api.get).mockResolvedValue({ data: lista });

      const res = await consultarEvidenciasLavado('srv-456');

      expect(api.get).toHaveBeenCalledWith('/servicios/srv-456/evidencias');
      expect(res).toEqual(lista);
    });
  });

  describe('procesamiento y subida nativa a Supabase Storage (Sin Response.blob())', () => {
    it('optimizarEvidencia redimensiona y comprime la imagen a formato JPEG', async () => {
      vi.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({
        uri: 'file:///cache/optimized.jpg',
        width: 1200,
        height: 900,
      });

      const res = await optimizarEvidencia('file:///cache/original.jpg');

      expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
        'file:///cache/original.jpg',
        [{ resize: { width: 1200 } }],
        { compress: 0.8, format: 'jpeg' },
      );
      expect(res).toBe('file:///cache/optimized.jpg');
    });

    it('leerArchivoComoArrayBuffer usa expo-file-system y decodifica a ArrayBuffer', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('SGVsbG8gV29ybGQ=');

      const arrayBuffer = await leerArchivoComoArrayBuffer('file:///local/photo.jpg');

      expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith('file:///local/photo.jpg', {
        encoding: 'base64',
      });
      expect(arrayBuffer).toBeInstanceOf(ArrayBuffer);
      expect(arrayBuffer.byteLength).toBe(11);
    });

    it('subirEvidenciaLavadero sube foto a Supabase Storage con ArrayBuffer y retorna la ruta en bucket (path)', async () => {
      vi.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({
        uri: 'file:///cache/opt.jpg',
        width: 1200,
        height: 900,
      });
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('SGVsbG8=');

      const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'path' }, error: null });

      const mockStorageFrom = vi.fn().mockReturnValue({ upload: mockUpload });
      const mockSupabase = {
        storage: {
          from: mockStorageFrom,
        },
      };
      vi.mocked(obtenerSupabaseConToken).mockReturnValue(mockSupabase as any);

      const path = await subirEvidenciaLavadero('srv-123', 'file:///cache/raw.jpg', 'foto');

      expect(mockStorageFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringContaining('servicios/srv-123/'),
        expect.any(ArrayBuffer),
        expect.objectContaining({ contentType: 'image/jpeg', upsert: false }),
      );
      expect(path).toMatch(/^servicios\/srv-123\/\d+_[a-z0-9]+\.jpg$/);
    });

    it('subirEvidenciaLavadero sube video mp4 sin manipular imagen y retorna la ruta en bucket (path)', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');

      const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'path' }, error: null });

      const mockStorageFrom = vi.fn().mockReturnValue({ upload: mockUpload });
      const mockSupabase = {
        storage: {
          from: mockStorageFrom,
        },
      };
      vi.mocked(obtenerSupabaseConToken).mockReturnValue(mockSupabase as any);

      const path = await subirEvidenciaLavadero('srv-123', 'file:///cache/clip.mp4', 'video');

      expect(ImageManipulator.manipulateAsync).not.toHaveBeenCalled();
      expect(mockStorageFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringMatching(/servicios\/srv-123\/.*\.mp4/),
        expect.any(ArrayBuffer),
        expect.objectContaining({ contentType: 'video/mp4', upsert: false }),
      );
      expect(path).toMatch(/^servicios\/srv-123\/\d+_[a-z0-9]+\.mp4$/);
    });

    it('subirEvidenciaLavadero soporta formato .mov de iOS con MIME video/quicktime', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');

      const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'path' }, error: null });

      const mockStorageFrom = vi.fn().mockReturnValue({ upload: mockUpload });
      const mockSupabase = {
        storage: {
          from: mockStorageFrom,
        },
      };
      vi.mocked(obtenerSupabaseConToken).mockReturnValue(mockSupabase as any);

      const path = await subirEvidenciaLavadero('srv-123', 'file:///cache/video_iphone.mov', 'video');

      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringMatching(/servicios\/srv-123\/.*\.mov/),
        expect.any(ArrayBuffer),
        expect.objectContaining({ contentType: 'video/quicktime', upsert: false }),
      );
      expect(path).toMatch(/^servicios\/srv-123\/\d+_[a-z0-9]+\.mov$/);
    });

    it('subirEvidenciaLavadero lanza excepción si fallan las subidas a Storage', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');
      const mockUpload = vi.fn().mockResolvedValue({ data: null, error: new Error('RLS Error') });
      const mockSupabase = {
        storage: {
          from: vi.fn().mockReturnValue({
            upload: mockUpload,
          }),
        },
      };
      vi.mocked(obtenerSupabaseConToken).mockReturnValue(mockSupabase as any);

      await expect(
        subirEvidenciaLavadero('srv-123', 'file:///cache/clip.mp4', 'video'),
      ).rejects.toThrow('No se pudo subir la evidencia al servidor de almacenamiento: RLS Error');
    });

    it('subirEvidenciaLavadero sube COMO EL CONDUCTOR: usa el access token de la sesión, no un cliente anónimo', async () => {
      vi.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({ uri: 'file:///cache/opt.jpg', width: 1, height: 1 });
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('SGVsbG8=');
      const upload = vi.fn().mockResolvedValue({ data: { path: 'p' }, error: null });
      vi.mocked(obtenerSupabaseConToken).mockReturnValue({ storage: { from: vi.fn().mockReturnValue({ upload }) } } as any);

      await subirEvidenciaLavadero('srv-123', 'file:///cache/raw.jpg', 'foto');

      expect(obtenerSupabaseConToken).toHaveBeenCalledWith('token-conductor');
      expect(upload).toHaveBeenCalledWith(expect.any(String), expect.any(ArrayBuffer), expect.objectContaining({ upsert: false }));
    });

    it('subirEvidenciaLavadero sin sesión no intenta subir y pide iniciar sesión', async () => {
      vi.mocked(tokenStorage.getAccess).mockResolvedValue(null);
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');

      await expect(subirEvidenciaLavadero('srv-123', 'file:///cache/clip.mp4', 'video')).rejects.toThrow('Tu sesión expiró');
      expect(obtenerSupabaseConToken).not.toHaveBeenCalled();
    });

    it('subirEvidenciaLavadero renueva el token una vez y reintenta si el token venció', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');
      const upload = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: new Error('exp claim timestamp check failed') })
        .mockResolvedValueOnce({ data: { path: 'p' }, error: null });
      vi.mocked(obtenerSupabaseConToken).mockReturnValue({ storage: { from: vi.fn().mockReturnValue({ upload }) } } as any);
      vi.mocked(refrescarSesion).mockResolvedValue({ accessToken: 'token-nuevo', refreshToken: 'r' } as any);

      const path = await subirEvidenciaLavadero('srv-123', 'file:///cache/clip.mp4', 'video');

      expect(refrescarSesion).toHaveBeenCalledTimes(1);
      expect(obtenerSupabaseConToken).toHaveBeenLastCalledWith('token-nuevo');
      expect(upload).toHaveBeenCalledTimes(2);
      expect(path).toMatch(/^servicios\/srv-123\//);
    });

    it('subirEvidenciaLavadero NO reintenta cuando la política de Storage rechaza la subida', async () => {
      vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');
      const upload = vi.fn().mockResolvedValue({ data: null, error: new Error('new row violates row-level security policy') });
      vi.mocked(obtenerSupabaseConToken).mockReturnValue({ storage: { from: vi.fn().mockReturnValue({ upload }) } } as any);

      await expect(subirEvidenciaLavadero('srv-123', 'file:///cache/clip.mp4', 'video')).rejects.toThrow('row-level security');
      expect(refrescarSesion).not.toHaveBeenCalled();
      expect(upload).toHaveBeenCalledTimes(1);
    });
  });

  describe('captura y selección de medios (Cámara y Galería)', () => {
    it('capturarFotoEvidencia solicita permisos y abre cámara para fotos', async () => {
      vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
        granted: true,
        status: ImagePicker.PermissionStatus.GRANTED,
        canAskAgain: true,
        expires: 'never',
      });
      vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///photo.jpg' } as any],
      });

      const uri = await capturarFotoEvidencia();

      expect(ImagePicker.requestCameraPermissionsAsync).toHaveBeenCalled();
      expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
        expect.objectContaining({ mediaTypes: ['images'] }),
      );
      expect(uri).toBe('file:///photo.jpg');
    });

    it('capturarVideoEvidencia solicita permisos y abre cámara para videos con límite de tiempo', async () => {
      vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
        granted: true,
        status: ImagePicker.PermissionStatus.GRANTED,
        canAskAgain: true,
        expires: 'never',
      });
      vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///video.mp4' } as any],
      });

      const uri = await capturarVideoEvidencia();

      expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
        expect.objectContaining({ mediaTypes: ['videos'], videoMaxDuration: 30 }),
      );
      expect(uri).toBe('file:///video.mp4');
    });

    it('capturarVideoEvidencia lanza error si el permiso de cámara fue denegado', async () => {
      vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
        granted: false,
        status: ImagePicker.PermissionStatus.DENIED,
        canAskAgain: true,
        expires: 'never',
      });

      await expect(capturarVideoEvidencia()).rejects.toThrow(
        'Se requiere permiso para usar la cámara y grabar el video de evidencia.',
      );
    });

    it('seleccionarVideoEvidencia abre galería con filtro de video', async () => {
      vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///selected-video.mp4' } as any],
      });

      const uri = await seleccionarVideoEvidencia();

      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
        expect.objectContaining({ mediaTypes: ['videos'] }),
      );
      expect(uri).toBe('file:///selected-video.mp4');
    });

    it('seleccionarFotoEvidencia abre galería con filtro de imágenes', async () => {
      vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///gallery-photo.jpg' } as any],
      });

      const uri = await seleccionarFotoEvidencia();

      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
        expect.objectContaining({ mediaTypes: ['images'] }),
      );
      expect(uri).toBe('file:///gallery-photo.jpg');
    });
  });
});
