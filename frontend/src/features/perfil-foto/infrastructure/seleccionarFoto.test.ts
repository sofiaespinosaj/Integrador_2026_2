import * as ImagePicker from 'expo-image-picker';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elegirDeGaleria, recuperarResultadoPendiente, tomarFoto } from './seleccionarFoto';

vi.mock('expo-image-picker', () => ({
  CameraType: { back: 'back', front: 'front' },
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  launchImageLibraryAsync: vi.fn(),
  getPendingResultAsync: vi.fn(),
}));

const FOTO = { canceled: false, assets: [{ uri: 'file:///x.jpg', width: 1200, height: 1200 }] };
const permiso = (granted: boolean, canAskAgain = true) => ({ granted, canAskAgain, status: granted ? 'granted' : 'denied', expires: 'never' });
beforeEach(() => vi.clearAllMocks());

describe('tomarFoto (cámara)', () => {
  it('con permiso: abre la cámara frontal con recorte cuadrado y sin EXIF', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(true) as never);
    vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue(FOTO as never);
    expect(await tomarFoto()).toEqual({ tipo: 'foto', uri: 'file:///x.jpg', ancho: 1200, alto: 1200 });
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false,
      cameraType: 'front',
    });
  });

  it('permiso denegado (se puede volver a preguntar): no abre la cámara y no está bloqueado (B4)', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(false, true) as never);
    expect(await tomarFoto()).toEqual({ tipo: 'permiso_denegado', origen: 'camara', bloqueado: false });
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('permiso denegado «para siempre»: bloqueado → solo «Abrir ajustes» (B6)', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(false, false) as never);
    expect(await tomarFoto()).toEqual({ tipo: 'permiso_denegado', origen: 'camara', bloqueado: true });
  });

  it('cancelar la cámara → cancelado, sin error (B6 de RF-02.7)', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(true) as never);
    vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await tomarFoto()).toEqual({ tipo: 'cancelado' });
  });

  it('un resultado sin imagen o sin ruta se trata como cancelado (no se envía basura)', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(true) as never);
    vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: false, assets: [] } as never);
    expect(await tomarFoto()).toEqual({ tipo: 'cancelado' });
    vi.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: false, assets: [{ uri: '', width: 1, height: 1 }] } as never);
    expect(await tomarFoto()).toEqual({ tipo: 'cancelado' });
  });

  it('nunca lanza: un fallo de la cámara es {tipo:error}; un fallo de permisos es permiso_denegado', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue(permiso(true) as never);
    vi.mocked(ImagePicker.launchCameraAsync).mockRejectedValue(new Error('camera unavailable'));
    expect(await tomarFoto()).toEqual({ tipo: 'error', origen: 'camara' });
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockRejectedValue(new Error('Missing camera permission'));
    expect(await tomarFoto()).toEqual({ tipo: 'permiso_denegado', origen: 'camara', bloqueado: true });
  });
});

describe('elegirDeGaleria', () => {
  it('abre el selector del sistema con recorte cuadrado, sin EXIF y sin cámara frontal', async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue(FOTO as never);
    expect(await elegirDeGaleria()).toEqual({ tipo: 'foto', uri: 'file:///x.jpg', ancho: 1200, alto: 1200 });
    const opciones = vi.mocked(ImagePicker.launchImageLibraryAsync).mock.calls[0][0] as Record<string, unknown>;
    expect(opciones).toMatchObject({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], exif: false });
    expect(opciones).not.toHaveProperty('cameraType');
  });

  it('devuelve las dimensiones reales (una imagen horizontal sin recorte nativo llega no cuadrada, R-13)', async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///h.jpg', width: 4000, height: 3000 }] } as never);
    expect(await elegirDeGaleria()).toMatchObject({ ancho: 4000, alto: 3000 });
  });

  it('cancelar → cancelado', async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await elegirDeGaleria()).toEqual({ tipo: 'cancelado' });
  });

  it('permiso de galería denegado donde el sistema lo exige → permiso_denegado/galeria (B5); otro fallo → error', async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValueOnce(new Error('Permission to access media library denied'));
    expect(await elegirDeGaleria()).toEqual({ tipo: 'permiso_denegado', origen: 'galeria', bloqueado: true });
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValueOnce(new Error('boom'));
    expect(await elegirDeGaleria()).toEqual({ tipo: 'error', origen: 'galeria' });
  });
});

describe('recuperarResultadoPendiente (Android destruyó la actividad, B13)', () => {
  it('hay foto pendiente → la devuelve', async () => {
    vi.mocked(ImagePicker.getPendingResultAsync).mockResolvedValue(FOTO as never);
    expect(await recuperarResultadoPendiente()).toEqual({ tipo: 'foto', uri: 'file:///x.jpg', ancho: 1200, alto: 1200 });
  });
  it('sin pendiente, con error de la cámara o con una excepción → null', async () => {
    vi.mocked(ImagePicker.getPendingResultAsync).mockResolvedValueOnce(null as never);
    expect(await recuperarResultadoPendiente()).toBeNull();
    vi.mocked(ImagePicker.getPendingResultAsync).mockResolvedValueOnce({ code: 'ERR', message: 'x' } as never);
    expect(await recuperarResultadoPendiente()).toBeNull();
    vi.mocked(ImagePicker.getPendingResultAsync).mockRejectedValueOnce(new Error('x'));
    expect(await recuperarResultadoPendiente()).toBeNull();
  });
});
