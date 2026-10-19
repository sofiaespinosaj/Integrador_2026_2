import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { crearValidationPipe } from '../../../common/validation.js';
import { FinalizarLavadoDto } from './finalizar-lavado.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: FinalizarLavadoDto }) as Promise<FinalizarLavadoDto>;

const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

describe('FinalizarLavadoDto', () => {
  it('acepta una URL de fotografía válida con nota y archivoUrl', async () => {
    const dto = await validar({
      archivoUrl: 'https://storage.supabase.co/bucket/final-1.jpg',
      nota: 'Vehículo listo y seco',
    });
    expect(dto.archivoUrl).toBe('https://storage.supabase.co/bucket/final-1.jpg');
    expect(dto.nota).toBe('Vehículo listo y seco');
  });

  it('acepta fotoFinalUrl con tipo "foto" y nota', async () => {
    const dto = await validar({
      fotoFinalUrl: 'https://storage.supabase.co/bucket/final-2.png',
      tipo: 'foto',
      nota: 'Listo para entrega',
    });
    expect(dto.fotoFinalUrl).toBe('https://storage.supabase.co/bucket/final-2.png');
    expect(dto.tipo).toBe('foto');
    expect(dto.nota).toBe('Listo para entrega');
  });

  it('acepta payload con archivoUrl, fotoFinalUrl y tipo foto simultáneamente', async () => {
    const dto = await validar({
      archivoUrl: 'https://storage.supabase.co/bucket/final-3.webp',
      fotoFinalUrl: 'https://storage.supabase.co/bucket/final-3.webp',
      tipo: 'foto',
    });
    expect(dto.archivoUrl).toBe('https://storage.supabase.co/bucket/final-3.webp');
    expect(dto.fotoFinalUrl).toBe('https://storage.supabase.co/bucket/final-3.webp');
    expect(dto.tipo).toBe('foto');
  });

  it('acepta un archivoPath relativo válido con nota', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-123/123456_abc.jpg',
      nota: 'Vehículo listo y seco',
    });
    expect(dto.archivoPath).toBe('servicios/srv-123/123456_abc.jpg');
    expect(dto.nota).toBe('Vehículo listo y seco');
  });

  it('rechaza si la ruta de fotografía final tiene extensión no permitida (ej: .pdf)', async () => {
    expect(await mensajeDe({ archivoPath: 'servicios/srv-123/documento.pdf' })).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza si la ruta de fotografía final contiene secuencias de path traversal (.. o //)', async () => {
    expect(await mensajeDe({ archivoPath: 'servicios/srv-123/../../etc/passwd.jpg' })).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
    expect(await mensajeDe({ archivoPath: 'servicios/srv-123//invalido.jpg' })).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza si la fotografía final tiene extensión no permitida (ej: .mp4)', async () => {
    expect(
      await mensajeDe({
        archivoUrl: 'https://storage.supabase.co/bucket/video.mp4',
      }),
    ).toBe('Formato de fotografía no permitido. Solo se admiten imágenes (JPG, PNG, WEBP)');
  });

  it('rechaza un tipo diferente a foto (ej: video)', async () => {
    expect(
      await mensajeDe({
        archivoUrl: 'https://storage.supabase.co/bucket/final.jpg',
        tipo: 'video',
      }),
    ).toBe('El tipo de evidencia solo puede ser foto');
  });
});
