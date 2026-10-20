import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { crearValidationPipe } from '../../../common/validation.js';
import { IniciarLavadoDto } from './iniciar-lavado.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: IniciarLavadoDto }) as Promise<IniciarLavadoDto>;

const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

const FOTO_VALIDA = {
  archivoPath: 'servicios/srv-123/evidencia-1.jpg',
  tipo: 'foto' as const,
  nota: 'Vehículo en bahía 2',
};

describe('IniciarLavadoDto', () => {
  it('acepta una lista válida de evidencias con archivoPath', async () => {
    const dto = await validar({
      evidencias: [FOTO_VALIDA],
    });
    expect(dto.evidencias).toHaveLength(1);
    expect(dto.evidencias[0].archivoPath).toBe(FOTO_VALIDA.archivoPath);
    expect(dto.evidencias[0].tipo).toBe('foto');
    expect(dto.evidencias[0].nota).toBe('Vehículo en bahía 2');
  });

  it('acepta evidencias con tipo opcional por omisión (foto)', async () => {
    const dto = await validar({
      evidencias: [{ archivoPath: 'servicios/srv-123/evidencia-2.png' }],
    });
    expect(dto.evidencias).toHaveLength(1);
    expect(dto.evidencias[0].archivoPath).toBe('servicios/srv-123/evidencia-2.png');
  });

  it('rechaza si no se envían evidencias o la lista está vacía', async () => {
    expect(await mensajeDe({})).toBe('Las evidencias deben ser una lista');
    expect(await mensajeDe({ evidencias: [] })).toBe('Debes adjuntar al menos una fotografía de evidencia');
  });

  it('rechaza si falta el campo archivoPath', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ tipo: 'foto' }],
      }),
    ).toBe('La evidencia es obligatoria');
  });

  it('rechaza si el tipo de evidencia no es foto ni video', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoPath: 'servicios/srv-123/ev.jpg', tipo: 'audio' }],
      }),
    ).toBe('El tipo de evidencia debe ser "foto" o "video"');
  });

  it('rechaza si se envían más de 8 evidencias en el lote inicial', async () => {
    const nueveEvidencias = Array.from({ length: 9 }, (_, i) => ({
      archivoPath: `servicios/srv-123/foto_${i + 1}.jpg`,
      tipo: 'foto',
    }));
    expect(await mensajeDe({ evidencias: nueveEvidencias })).toBe(
      'No puedes enviar más de 8 evidencias en el lote inicial',
    );
  });

  // --- Pruebas específicas de los vectores de ataque IDOR / Path Traversal ---
  it('rechaza URL externa: https://evil.com/x.jpg', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoPath: 'https://evil.com/x.jpg' }],
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza ruta fuera del espacio de servicios: verificaciones/abc/foto.jpg', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoPath: 'verificaciones/abc/foto.jpg' }],
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza path traversal: servicios/OTRO/../x.jpg', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoPath: 'servicios/OTRO/../x.jpg' }],
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza secuencias de barras duplicadas: servicios/srv-123//foto.jpg', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoPath: 'servicios/srv-123//foto.jpg' }],
      }),
    ).toBe(
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
    );
  });

  it('rechaza campo obsoleto archivoUrl (forbidNonWhitelisted)', async () => {
    expect(
      await mensajeDe({
        evidencias: [
          {
            archivoPath: 'servicios/srv-123/foto.jpg',
            archivoUrl: 'servicios/srv-123/foto.jpg',
          },
        ],
      }),
    ).toBe('El campo "archivoUrl" no está permitido');
  });
});
