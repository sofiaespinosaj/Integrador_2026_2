import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { AceptacionDto, AceptarDto } from './aceptacion.dto.js';

const pipe = crearValidationPipe();
const validar = <T>(metatype: new () => T, tipo: 'body' | 'query', cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: tipo, metatype }) as Promise<T>;
const mensajeDe = async <T>(metatype: new () => T, tipo: 'body' | 'query', cuerpo: unknown) => {
  try {
    await validar(metatype, tipo, cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

describe('AceptarDto (cuerpo de POST /aceptaciones)', () => {
  it('acepta solo { tipo } (los flujos que no envían versión no cambian)', async () => {
    const dto = await validar(AceptarDto, 'body', { tipo: 'biometria' });
    expect(dto.tipo).toBe('biometria');
    expect(dto.version).toBeUndefined();
  });

  it('acepta { tipo, version }', async () => {
    expect(await validar(AceptarDto, 'body', { tipo: 'servicio', version: '1.0' })).toMatchObject({
      tipo: 'servicio',
      version: '1.0',
    });
  });

  it.each(['1.0', '1.1-prueba', '2', 'v1.2.3', 'A'.repeat(20)])('la versión «%s» es válida', async (version) => {
    expect((await validar(AceptarDto, 'body', { tipo: 'servicio', version })).version).toBe(version);
  });

  it.each(['', ' 1.0', '1.0 ', '1 0', 'a'.repeat(21), '1.0;drop', '../1.0', 'versión'])(
    'la versión «%s» → 400 «La versión no es válida»',
    async (version) => {
      expect(await mensajeDe(AceptarDto, 'body', { tipo: 'servicio', version })).toBe('La versión no es válida');
    },
  );

  it.each([1, 1.5, true, ['1.0'], { v: 1 }])('una versión que no es texto (%j) → 400', async (version) => {
    expect(await mensajeDe(AceptarDto, 'body', { tipo: 'servicio', version })).toBe('La versión no es válida');
  });

  it('el tipo sigue siendo obligatorio y válido', async () => {
    expect(await mensajeDe(AceptarDto, 'body', { version: '1.0' })).toBe('El tipo de documento no existe');
    expect(await mensajeDe(AceptarDto, 'body', { tipo: 'inventado', version: '1.0' })).toBe('El tipo de documento no existe');
  });

  it('cualquier otro campo → 400 por campo no permitido', async () => {
    expect(await mensajeDe(AceptarDto, 'body', { tipo: 'servicio', rol: 'admin' })).toBe('El campo "rol" no está permitido');
    expect(await mensajeDe(AceptarDto, 'body', { tipo: 'servicio', userId: 'x' })).toBe('El campo "userId" no está permitido');
  });
});

describe('AceptacionDto (consulta de GET /aceptaciones/estado)', () => {
  it('acepta solo el tipo', async () => {
    expect((await validar(AceptacionDto, 'query', { tipo: 'servicio' })).tipo).toBe('servicio');
  });

  it('un `version` en la consulta sigue siendo un campo no permitido', async () => {
    expect(await mensajeDe(AceptacionDto, 'query', { tipo: 'servicio', version: '1.0' })).toBe(
      'El campo "version" no está permitido',
    );
  });
});
