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
  it('acepta un archivoPath válido de fotografía final con nota', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-123/123456_abc.jpg',
      nota: 'Vehículo listo y seco',
    });
    expect(dto.archivoPath).toBe('servicios/srv-123/123456_abc.jpg');
    expect(dto.nota).toBe('Vehículo listo y seco');
  });

  it('acepta archivoPath con tipo "foto" explícito', async () => {
    const dto = await validar({
      archivoPath: 'servicios/srv-123/final.webp',
      tipo: 'foto',
    });
    expect(dto.archivoPath).toBe('servicios/srv-123/final.webp');
    expect(dto.tipo).toBe('foto');
  });

  it('rechaza si falta la fotografía final', async () => {
    expect(await mensajeDe({})).toBe('La fotografía final de entrega es obligatoria');
  });

  it('rechaza si la ruta de fotografía final tiene extensión no permitida (ej: .pdf)', async () => {
    expect(await mensajeDe({ archivoPath: 'servicios/srv-123/documento.pdf' })).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza un tipo diferente a foto (ej: video)', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123/final.jpg',
        tipo: 'video',
      }),
    ).toBe('El tipo de evidencia solo puede ser foto');
  });

  // --- Pruebas específicas de los vectores de ataque IDOR / Path Traversal ---
  it('rechaza URL externa: https://evil.com/x.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'https://evil.com/x.jpg',
      }),
    ).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza ruta fuera del espacio de servicios: verificaciones/abc/foto.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'verificaciones/abc/foto.jpg',
      }),
    ).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza path traversal: servicios/OTRO/../x.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/OTRO/../x.jpg',
      }),
    ).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza barras duplicadas: servicios/srv-123//final.jpg', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123//final.jpg',
      }),
    ).toBe(
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza campos obsoletos archivoUrl y fotoFinalUrl (forbidNonWhitelisted)', async () => {
    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123/final.jpg',
        archivoUrl: 'servicios/srv-123/final.jpg',
      }),
    ).toBe('El campo "archivoUrl" no está permitido');

    expect(
      await mensajeDe({
        archivoPath: 'servicios/srv-123/final.jpg',
        fotoFinalUrl: 'servicios/srv-123/final.jpg',
      }),
    ).toBe('El campo "fotoFinalUrl" no está permitido');
  });
});
