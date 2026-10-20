import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as FileSystem from 'expo-file-system/legacy';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { subirEvidenciaLavadero } from './conductor-lavadero.api';

vi.mock('@/core/api/client', () => ({ api: { post: vi.fn(), get: vi.fn() }, refrescarSesion: vi.fn() }));
vi.mock('@/core/lib/supabase', () => ({ obtenerSupabaseConToken: vi.fn() }));
vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({ tokenStorage: { getAccess: vi.fn() } }));
vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  launchImageLibraryAsync: vi.fn(),
}));
vi.mock('expo-image-manipulator', () => ({ manipulateAsync: vi.fn(), SaveFormat: { JPEG: 'jpeg' } }));
vi.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: vi.fn(),
  EncodingType: { Base64: 'base64' },
}));

// HU16 · FASE 1 (rojo): solo se aceptan .mp4 y .mov, validados ANTES de leer o subir el archivo.
describe('subirEvidenciaLavadero · validación estricta de video antes de subir', () => {
  let mockUpload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AAAA');
    mockUpload = vi.fn().mockResolvedValue({ data: { path: 'p' }, error: null });
    vi.mocked(tokenStorage.getAccess).mockResolvedValue('token-conductor');
    vi.mocked(obtenerSupabaseConToken).mockReturnValue({
      storage: { from: vi.fn().mockReturnValue({ upload: mockUpload }) },
    } as never);
  });

  it.each(['file:///cache/clip.avi', 'file:///cache/clip.webm', 'file:///cache/clip.mkv', 'file:///cache/clip', 'content://media/123'])(
    'rechaza %s sin leer el archivo ni subirlo',
    async (uri) => {
      await expect(subirEvidenciaLavadero('srv-1', uri, 'video')).rejects.toThrow(/mp4|mov/i);
      expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
      expect(mockUpload).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['file:///cache/clip.mp4', 'video/mp4', 'mp4'],
    ['file:///cache/clip.MOV', 'video/quicktime', 'mov'],
    ['file:///cache/clip.mov?token=1', 'video/quicktime', 'mov'],
  ])('acepta %s con el MIME exacto %s', async (uri, mime, ext) => {
    const ruta = await subirEvidenciaLavadero('srv-1', uri, 'video');
    expect(mockUpload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^servicios/srv-1/.+\\.${ext}$`)),
      expect.any(ArrayBuffer),
      expect.objectContaining({ contentType: mime, upsert: false }),
    );
    expect(ruta).toMatch(new RegExp(`\\.${ext}$`));
  });
});
