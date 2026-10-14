import { beforeEach, describe, expect, it, vi } from 'vitest';
import { manipulateAsync } from 'expo-image-manipulator';
import { calcularAccionResize, LADO_LARGO_MAX, OPCIONES_CAPTURA, prepararFoto } from './prepararFoto';

vi.mock('expo-image-manipulator', () => ({
  manipulateAsync: vi.fn(),
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
}));

// HU13 · T42 · RF-15, RF-15b. La app entrega al backend un JPEG con los píxeles ya en el sentido correcto, de lado largo ≤ 1600 px y
// SIN EXIF (re-codificar con manipulateAsync no lo conserva). El servidor mide los píxeles tal cual y rechaza una orientación EXIF ≠ 1.
beforeEach(() => vi.clearAllMocks());

describe('OPCIONES_CAPTURA', () => {
  it('captura con skipProcessing:false (Expo garantiza la imagen orientada) y sin EXIF', () => {
    expect(OPCIONES_CAPTURA.skipProcessing).toBe(false);
    expect(OPCIONES_CAPTURA.exif).toBe(false);
    expect(OPCIONES_CAPTURA.base64).toBe(false);
  });
});

describe('calcularAccionResize', () => {
  it('lado largo máximo de 1600 px', () => {
    expect(LADO_LARGO_MAX).toBe(1600);
  });
  it('apaisada más ancha que el máximo: reduce el ancho', () => {
    expect(calcularAccionResize(4000, 3000)).toEqual({ resize: { width: 1600 } });
  });
  it('vertical más alta que el máximo: reduce el alto', () => {
    expect(calcularAccionResize(3000, 4000)).toEqual({ resize: { height: 1600 } });
  });
  it('cuadrada: reduce el ancho', () => {
    expect(calcularAccionResize(3000, 3000)).toEqual({ resize: { width: 1600 } });
  });
  it('no amplía: si el lado largo ya cabe, no hay acción', () => {
    expect(calcularAccionResize(1600, 900)).toBeNull();
    expect(calcularAccionResize(1280, 720)).toBeNull();
    expect(calcularAccionResize(900, 1600)).toBeNull();
  });
  it('un píxel por encima del máximo sí reduce', () => {
    expect(calcularAccionResize(1601, 900)).toEqual({ resize: { width: 1600 } });
  });
  it.each([[0, 100], [100, 0], [-1, 100], [Number.NaN, 100], [100, Number.NaN], [undefined, 100]])(
    'dimensiones desconocidas (%s × %s): no hay acción de tamaño y no falla',
    (ancho, alto) => {
      expect(calcularAccionResize(ancho as number, alto as number)).toBeNull();
    },
  );
});

describe('prepararFoto', () => {
  it('re-codifica a JPEG con compresión 0,8 y reduce a 1600 px cuando hace falta', async () => {
    vi.mocked(manipulateAsync).mockResolvedValue({ uri: 'file:///salida.jpg', width: 1600, height: 1200 });
    const r = await prepararFoto({ uri: 'file:///camara.jpg', ancho: 4000, alto: 3000 });
    expect(manipulateAsync).toHaveBeenCalledWith('file:///camara.jpg', [{ resize: { width: 1600 } }], { compress: 0.8, format: 'jpeg' });
    expect(r).toEqual({ uri: 'file:///salida.jpg', ancho: 1600, alto: 1200 });
  });

  it('aunque no haga falta reducir, SIEMPRE re-codifica (así se eliminan los metadatos)', async () => {
    vi.mocked(manipulateAsync).mockResolvedValue({ uri: 'file:///salida.jpg', width: 1280, height: 720 });
    await prepararFoto({ uri: 'file:///camara.jpg', ancho: 1280, alto: 720 });
    expect(manipulateAsync).toHaveBeenCalledWith('file:///camara.jpg', [], { compress: 0.8, format: 'jpeg' });
  });

  it('nunca pide base64 ni rotación manual (la orientación ya viene en los píxeles)', async () => {
    vi.mocked(manipulateAsync).mockResolvedValue({ uri: 'u', width: 1, height: 1 });
    await prepararFoto({ uri: 'u', ancho: 4000, alto: 3000 });
    const [, acciones, opciones] = vi.mocked(manipulateAsync).mock.calls[0];
    expect(JSON.stringify(acciones)).not.toMatch(/rotate|flip/);
    expect(opciones).not.toHaveProperty('base64');
  });

  it('si el manipulador falla, NO manda el original sin procesar: lanza un error legible', async () => {
    vi.mocked(manipulateAsync).mockRejectedValue(new Error('native crash con detalles internos'));
    await expect(prepararFoto({ uri: 'u', ancho: 4000, alto: 3000 })).rejects.toThrow('No pudimos preparar la foto. Vuelve a tomarla.');
  });

  it('un resultado sin ruta se trata como fallo', async () => {
    vi.mocked(manipulateAsync).mockResolvedValue({ uri: '', width: 10, height: 10 });
    await expect(prepararFoto({ uri: 'u', ancho: 10, alto: 10 })).rejects.toThrow('No pudimos preparar la foto');
  });
});
