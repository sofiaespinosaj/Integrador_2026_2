import { ImageManipulator } from 'expo-image-manipulator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CALIDAD_JPEG_PERFIL, LADO_PERFIL_MAX, MENSAJE_FALLO_PREPARAR, prepararFotoPerfil } from './prepararFotoPerfil';

// El mock imita la API NUEVA: ImageManipulator.manipulate(uri) → contexto encadenable → renderAsync() → imagen.saveAsync().
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: vi.fn() },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
}));

function montar(guardado: unknown = { uri: 'file:///salida.jpg', width: 800, height: 800 }) {
  const imagen = { saveAsync: vi.fn(async () => guardado), release: vi.fn() };
  const contexto = { crop: vi.fn(), resize: vi.fn(), renderAsync: vi.fn(async () => imagen), release: vi.fn() };
  vi.mocked(ImageManipulator.manipulate).mockReturnValue(contexto as never);
  return { contexto, imagen };
}
beforeEach(() => vi.clearAllMocks());

describe('prepararFotoPerfil (API nueva de expo-image-manipulator)', () => {
  it('fija el lado máximo en 800 px y la calidad en 0,8', () => {
    expect(LADO_PERFIL_MAX).toBe(800);
    expect(CALIDAD_JPEG_PERFIL).toBe(0.8);
  });

  it('cuadrada grande: reduce a 800 de ancho, sin recorte, y re-codifica a JPEG 0,8', async () => {
    const { contexto, imagen } = montar();
    const r = await prepararFotoPerfil({ uri: 'file:///in.jpg', ancho: 3000, alto: 3000 });
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///in.jpg');
    expect(contexto.crop).not.toHaveBeenCalled();
    expect(contexto.resize).toHaveBeenCalledWith({ width: 800 });
    expect(imagen.saveAsync).toHaveBeenCalledWith({ compress: 0.8, format: 'jpeg' });
    expect(r).toEqual({ uri: 'file:///salida.jpg', ancho: 800, alto: 800 });
  });

  it('cuadrada pequeña: no amplía (sin resize)', async () => {
    const { contexto } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 600, alto: 600 });
    expect(contexto.resize).not.toHaveBeenCalled();
  });

  it('exactamente 800: no hace resize', async () => {
    const { contexto } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 800, alto: 800 });
    expect(contexto.resize).not.toHaveBeenCalled();
  });

  it('horizontal: recorta al centro y luego reduce (el recorte va antes del resize)', async () => {
    const { contexto } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 4000, alto: 3000 });
    expect(contexto.crop).toHaveBeenCalledWith({ originX: 500, originY: 0, width: 3000, height: 3000 });
    expect(contexto.resize).toHaveBeenCalledWith({ width: 800 });
    expect(contexto.crop.mock.invocationCallOrder[0]).toBeLessThan(contexto.resize.mock.invocationCallOrder[0]);
  });

  it('vertical pequeña: recorta pero no amplía', async () => {
    const { contexto } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 500, alto: 700 });
    expect(contexto.crop).toHaveBeenCalledWith({ originX: 0, originY: 100, width: 500, height: 500 });
    expect(contexto.resize).not.toHaveBeenCalled();
  });

  it('dimensiones desconocidas: solo re-codifica (sin recorte ni resize inventados)', async () => {
    const { contexto, imagen } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 0, alto: Number.NaN });
    expect(contexto.crop).not.toHaveBeenCalled();
    expect(contexto.resize).not.toHaveBeenCalled();
    expect(imagen.saveAsync).toHaveBeenCalled();
  });

  it('libera la imagen y el contexto al terminar', async () => {
    const { contexto, imagen } = montar();
    await prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 });
    expect(imagen.release).toHaveBeenCalled();
    expect(contexto.release).toHaveBeenCalled();
  });

  describe('si el manipulador falla NO se manda el original', () => {
    it('falla al renderizar', async () => {
      const { contexto } = montar();
      contexto.renderAsync.mockRejectedValueOnce(new Error('nativo'));
      await expect(prepararFotoPerfil({ uri: 'file:///original.jpg', ancho: 900, alto: 900 })).rejects.toThrow(MENSAJE_FALLO_PREPARAR);
      expect(contexto.release).toHaveBeenCalled();
    });
    it('falla al guardar', async () => {
      const { imagen } = montar();
      imagen.saveAsync.mockRejectedValueOnce(new Error('disco lleno'));
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).rejects.toThrow(MENSAJE_FALLO_PREPARAR);
      expect(imagen.release).toHaveBeenCalled();
    });
    it('falla al crear el contexto', async () => {
      vi.mocked(ImageManipulator.manipulate).mockImplementationOnce(() => {
        throw new Error('uri inválida');
      });
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).rejects.toThrow(MENSAJE_FALLO_PREPARAR);
    });
    it('el resultado no trae ruta', async () => {
      montar({ uri: '', width: 1, height: 1 });
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).rejects.toThrow(MENSAJE_FALLO_PREPARAR);
      montar(null);
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).rejects.toThrow(MENSAJE_FALLO_PREPARAR);
    });
    it('el mensaje no revela el error técnico', async () => {
      const { contexto } = montar();
      contexto.renderAsync.mockRejectedValueOnce(new Error('/data/user/0/secreto.jpg'));
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).rejects.not.toThrow(/secreto/);
    });
    it('un fallo al liberar no tapa el resultado', async () => {
      const { imagen } = montar();
      imagen.release.mockImplementationOnce(() => {
        throw new Error('ya liberada');
      });
      await expect(prepararFotoPerfil({ uri: 'u', ancho: 900, alto: 900 })).resolves.toMatchObject({ uri: 'file:///salida.jpg' });
    });
  });
});
