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
  it('acepta una foto válida con URL y nota', async () => {
    const dto = await validar({
      archivoUrl: 'https://storage.supabase.co/bucket/foto1.jpg',
      tipo: 'foto',
      nota: 'Espuma aplicada en carrocería',
    });
    expect(dto.archivoUrl).toBe('https://storage.supabase.co/bucket/foto1.jpg');
    expect(dto.tipo).toBe('foto');
    expect(dto.nota).toBe('Espuma aplicada en carrocería');
  });

  it('acepta un video válido', async () => {
    const dto = await validar({
      archivoUrl: 'https://storage.supabase.co/bucket/clip.mp4',
      tipo: 'video',
    });
    expect(dto.archivoUrl).toBe('https://storage.supabase.co/bucket/clip.mp4');
    expect(dto.tipo).toBe('video');
  });

  it('acepta una foto con archivoPath relativo y nota', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-1/foto1.jpg',
      tipo: 'foto',
      nota: 'Foto con path relativo',
    });
    expect(dto.archivoPath).toBe('servicios/srv-1/foto1.jpg');
    expect(dto.tipo).toBe('foto');
  });

  it('rechaza si falta la evidencia', async () => {
    expect(await mensajeDe({ tipo: 'foto' })).toBe('La evidencia es obligatoria');
  });

  it('rechaza si la extensión no es permitida (ej: .exe o .pdf)', async () => {
    expect(
      await mensajeDe({
        archivoUrl: 'https://storage.supabase.co/bucket/malware.exe',
        tipo: 'foto',
      }),
    ).toBe('Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)');
  });

  it('rechaza si falta el tipo o es diferente a foto/video', async () => {
    expect(
      await mensajeDe({
        archivoUrl: 'https://storage.supabase.co/bucket/foto.jpg',
        tipo: 'documento',
      }),
    ).toBe('El tipo de evidencia debe ser "foto" o "video"');
  });

  it('rechaza evidencias con secuencias de path traversal (.. o //)', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-1/../../malicioso.mp4',
        tipo: 'video',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-1//video.mp4',
        tipo: 'video',
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });
});
