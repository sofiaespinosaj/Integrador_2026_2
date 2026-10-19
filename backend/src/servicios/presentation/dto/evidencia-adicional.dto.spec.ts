import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { crearValidationPipe } from '../../../common/validation.js';
import { EvidenciaAdicionalDto } from './evidencia-adicional.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: EvidenciaAdicionalDto }) as Promise<EvidenciaAdicionalDto>;

const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

describe('EvidenciaAdicionalDto', () => {
  it('acepta una foto válida con archivoPath y nota', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-123/foto1.jpg',
      tipo: 'foto',
      nota: 'Espuma aplicada en carrocería',
    });
    expect(dto.archivoPath).toBe('servicios/srv-123/foto1.jpg');
    expect(dto.tipo).toBe('foto');
    expect(dto.nota).toBe('Espuma aplicada en carrocería');
  });

  it('acepta un video válido con archivoPath', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-123/clip.mp4',
      tipo: 'video',
    });
    expect(dto.archivoPath).toBe('servicios/srv-123/clip.mp4');
    expect(dto.tipo).toBe('video');
  });

  it('rechaza si falta la evidencia', async () => {
    expect(await mensajeDe({ tipo: 'foto' })).toBe('La evidencia es obligatoria');
  });

  it('rechaza si falta el tipo o es diferente a foto/video', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123/foto.jpg',
        tipo: 'documento',
      }),
    ).toBe('El tipo de evidencia debe ser "foto" o "video"');
  });

  // --- Pruebas específicas de los vectores de ataque IDOR / Path Traversal ---
  it('rechaza URL externa: https://evil.com/x.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'https://evil.com/x.jpg',
        tipo: 'foto',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza ruta fuera del espacio de servicios: verificaciones/abc/foto.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'verificaciones/abc/foto.jpg',
        tipo: 'foto',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza path traversal: servicios/OTRO/../x.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/OTRO/../x.jpg',
        tipo: 'foto',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza barras duplicadas: servicios/srv-123//video.mp4', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123//video.mp4',
        tipo: 'video',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza campo obsoleto archivoUrl (forbidNonWhitelisted)', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123/foto.jpg',
        archivoUrl: 'servicios/srv-123/foto.jpg',
        tipo: 'foto',
      }),
    ).toBe('El campo "archivoUrl" no está permitido');
  });
});
