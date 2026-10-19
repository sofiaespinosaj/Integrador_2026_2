import { BadRequestException } from '@nestjs/common';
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
  archivoUrl: 'https://storage.supabase.co/bucket/evidencia-1.jpg',
  tipo: 'foto',
  nota: 'Vehículo en bahía 2',
};

describe('IniciarLavadoDto', () => {
  it('acepta una lista válida de evidencias', async () => {
    const dto = await validar({
      evidencias: [FOTO_VALIDA],
    });
    expect(dto.evidencias).toHaveLength(1);
    expect(dto.evidencias[0].archivoUrl).toBe(FOTO_VALIDA.archivoUrl);
    expect(dto.evidencias[0].tipo).toBe('foto');
    expect(dto.evidencias[0].nota).toBe('Vehículo en bahía 2');
  });

  it('acepta evidencias con tipo opcional por omisión', async () => {
    const dto = await validar({
      evidencias: [{ archivoUrl: 'https://storage.supabase.co/bucket/evidencia-2.jpg' }],
    });
    expect(dto.evidencias).toHaveLength(1);
    expect(dto.evidencias[0].archivoUrl).toBe('https://storage.supabase.co/bucket/evidencia-2.jpg');
  });

  it('acepta evidencias con archivoPath relativo', async () => {
    const dto = await validar({
      evidencias: [{ archivoPath: 'servicios/srv-1/evidencia.jpg' }],
    });
    expect(dto.evidencias).toHaveLength(1);
    expect(dto.evidencias[0].archivoPath).toBe('servicios/srv-1/evidencia.jpg');
  });

  it('rechaza si no se envían evidencias o la lista está vacía', async () => {
    expect(await mensajeDe({})).toBe('Las evidencias deben ser una lista');
    expect(await mensajeDe({ evidencias: [] })).toBe('Debes adjuntar al menos una fotografía de evidencia');
  });

  it('rechaza si una evidencia no tiene formato permitido', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoUrl: 'invalido.txt' }],
      }),
    ).toBe('Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)');
  });

  it('rechaza si el tipo de evidencia no es foto ni video', async () => {
    expect(
      await mensajeDe({
        evidencias: [{ archivoUrl: 'https://storage.supabase.co/bucket/ev.jpg', tipo: 'audio' }],
      }),
    ).toBe('El tipo de evidencia debe ser "foto" o "video"');
  });

  it('rechaza campos no permitidos en el payload', async () => {
    expect(
      await mensajeDe({
        evidencias: [FOTO_VALIDA],
        campoNoAutorizado: 'hack',
      }),
    ).toBe('El campo "campoNoAutorizado" no está permitido');
  });
});
