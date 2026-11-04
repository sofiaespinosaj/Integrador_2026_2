import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { CrearServicioDto } from './crear-servicio.dto.js';

const VALIDO = {
  id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
  tipoLavadoId: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca',
  vehiculoId: '11111111-1111-4111-8111-111111111111',
  direccion: 'Cra 23 # 45-12, torre 2',
  latitud: 5.0703,
  longitud: -75.5138,
  fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
  indicacionesAcceso: 'Llaves en portería',
};

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: CrearServicioDto }) as Promise<CrearServicioDto>;
const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

describe('CrearServicioDto', () => {
  it('acepta una solicitud completa', async () => {
    const dto = await validar({ ...VALIDO });
    expect(dto).toMatchObject(VALIDO);
  });

  it('acepta una solicitud sin indicaciones (son opcionales)', async () => {
    const { indicacionesAcceso: _omitida, ...sin } = VALIDO;
    const dto = await validar(sin);
    expect(dto.indicacionesAcceso).toBeUndefined();
  });

  describe('lo que el cliente no puede mandar', () => {
    it('precio → 400 «El campo "precio" no está permitido»', async () => {
      expect(await mensajeDe({ ...VALIDO, precio: 1 })).toBe('El campo "precio" no está permitido');
    });

    it.each(['monto', 'descuento', 'estado', 'clienteId', 'conductorId', 'direccionEntrega', 'role'])(
      '%s → 400 por campo no permitido',
      async (campo) => {
        expect(await mensajeDe({ ...VALIDO, [campo]: 'x' })).toBe(`El campo "${campo}" no está permitido`);
      },
    );
  });

  describe('identificadores', () => {
    it.each([undefined, '', 'abc', '3f2b8c1e-6d4a-1b8e-9c1d-2a7e5f0b9d41', 123])(
      'id inválido (%j) → mensaje del identificador de la solicitud',
      async (id) => {
        expect(await mensajeDe({ ...VALIDO, id })).toBe('El identificador de la solicitud no es válido');
      },
    );

    it('el id debe ser UUID v4', async () => {
      // versión 1: válido como UUID pero no como v4
      expect(await mensajeDe({ ...VALIDO, id: 'c232ab00-9414-11ec-b3c8-9f6bdeced846' })).toBe(
        'El identificador de la solicitud no es válido',
      );
    });

    it.each([undefined, '', 'no-es-uuid'])('tipoLavadoId inválido (%j)', async (tipoLavadoId) => {
      expect(await mensajeDe({ ...VALIDO, tipoLavadoId })).toBe('El tipo de lavado no es válido');
    });

    it.each([undefined, '', 'no-es-uuid'])('vehiculoId inválido (%j)', async (vehiculoId) => {
      expect(await mensajeDe({ ...VALIDO, vehiculoId })).toBe('El vehículo no es válido');
    });

    it('acepta un lavaderoId válido (opcional)', async () => {
      const dto = await validar({ ...VALIDO, lavaderoId: 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d' });
      expect(dto.lavaderoId).toBe('a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d');
    });

    it('lavaderoId con espacios al inicio y al final se recorta antes de validar', async () => {
      const dto = await validar({ ...VALIDO, lavaderoId: '  a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d  ' });
      expect(dto.lavaderoId).toBe('a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d');
    });

    it.each(['', 'no-es-uuid', 123])('lavaderoId inválido (%j)', async (lavaderoId) => {
      expect(await mensajeDe({ ...VALIDO, lavaderoId })).toBe('El lavadero no es válido');
    });
  });

  describe('dirección', () => {
    it.each(['', '   ', undefined])('vacía (%j) → «La dirección es obligatoria»', async (direccion) => {
      expect(await mensajeDe({ ...VALIDO, direccion })).toBe('La dirección es obligatoria');
    });

    it('corta (4 caracteres) → entre 5 y 200', async () => {
      expect(await mensajeDe({ ...VALIDO, direccion: 'Cra1' })).toBe('La dirección debe tener entre 5 y 200 caracteres');
    });

    it('con 5 y con 200 caracteres es válida; con 201 no', async () => {
      expect((await validar({ ...VALIDO, direccion: 'a'.repeat(5) })).direccion).toHaveLength(5);
      expect((await validar({ ...VALIDO, direccion: 'a'.repeat(200) })).direccion).toHaveLength(200);
      expect(await mensajeDe({ ...VALIDO, direccion: 'a'.repeat(201) })).toBe(
        'La dirección debe tener entre 5 y 200 caracteres',
      );
    });

    it('recorta los espacios del inicio y del final antes de contar', async () => {
      const dto = await validar({ ...VALIDO, direccion: '   Cra 23 # 45-12   ' });
      expect(dto.direccion).toBe('Cra 23 # 45-12');
      expect(await mensajeDe({ ...VALIDO, direccion: '  ab  ' })).toBe('La dirección debe tener entre 5 y 200 caracteres');
    });

    it('un número no es una dirección', async () => {
      expect(await mensajeDe({ ...VALIDO, direccion: 12345 })).toBe('La dirección es obligatoria');
    });
  });

  describe('coordenadas', () => {
    it.each([-90.0001, 90.0001, Number.NaN, 'cinco', null, undefined])('latitud inválida (%j)', async (latitud) => {
      expect(await mensajeDe({ ...VALIDO, latitud })).toBe('La ubicación no es válida');
    });

    it.each([-180.0001, 180.0001, Number.NaN, 'cinco', null, undefined])('longitud inválida (%j)', async (longitud) => {
      expect(await mensajeDe({ ...VALIDO, longitud })).toBe('La ubicación no es válida');
    });

    it('acepta los extremos válidos (−90, 90, −180, 180)', async () => {
      await expect(validar({ ...VALIDO, latitud: -90, longitud: -180 })).resolves.toBeDefined();
      await expect(validar({ ...VALIDO, latitud: 90, longitud: 180 })).resolves.toBeDefined();
    });
  });

  describe('fecha y hora', () => {
    it.each([
      undefined,
      '',
      'mañana',
      '2026-10-07',
      '2026-10-07 12:00:00',
      '2026-10-07T12:00:00',
      '2026-10-07T12:00:00-05:00',
      '2026-13-45T12:00:00.000Z',
      1791288000000,
    ])('inválida (%j)', async (fechaHoraRecogida) => {
      expect(await mensajeDe({ ...VALIDO, fechaHoraRecogida })).toBe('La fecha y hora no son válidas');
    });

    it('acepta un instante UTC con «Z», con o sin milisegundos', async () => {
      await expect(validar({ ...VALIDO, fechaHoraRecogida: '2026-10-07T12:00:00Z' })).resolves.toBeDefined();
      await expect(validar({ ...VALIDO, fechaHoraRecogida: '2026-10-07T12:00:00.000Z' })).resolves.toBeDefined();
    });
  });

  describe('indicaciones de acceso', () => {
    it.each(['', '   ', '\n\t '])('vacías (%j) cuentan como ausentes', async (indicacionesAcceso) => {
      expect((await validar({ ...VALIDO, indicacionesAcceso })).indicacionesAcceso).toBeUndefined();
    });

    it('recorta espacios y conserva los saltos de línea del medio', async () => {
      const dto = await validar({ ...VALIDO, indicacionesAcceso: '  Llaves en portería.\nTorre 2, apto 502  ' });
      expect(dto.indicacionesAcceso).toBe('Llaves en portería.\nTorre 2, apto 502');
    });

    it('con 500 caracteres es válida; con 501 no', async () => {
      expect((await validar({ ...VALIDO, indicacionesAcceso: 'a'.repeat(500) })).indicacionesAcceso).toHaveLength(500);
      expect(await mensajeDe({ ...VALIDO, indicacionesAcceso: 'a'.repeat(501) })).toBe(
        'Las indicaciones no pueden pasar de 500 caracteres',
      );
    });

    it('un número no es una indicación', async () => {
      expect(await mensajeDe({ ...VALIDO, indicacionesAcceso: 12345 })).toBe('Las indicaciones de acceso no son válidas');
    });
  });

  describe('notas o recomendaciones especiales (HUM4)', () => {
    it.each(['', '   ', '\n\t '])('vacías (%j) cuentan como ausentes', async (notas) => {
      expect((await validar({ ...VALIDO, notas })).notas).toBeUndefined();
    });

    it('recorta espacios y conserva los saltos de línea del medio', async () => {
      const dto = await validar({ ...VALIDO, notas: '  No usar cera en parabrisas.\nCuidado con el sensor.  ' });
      expect(dto.notas).toBe('No usar cera en parabrisas.\nCuidado con el sensor.');
    });

    it('con 300 caracteres es válida; con 301 no', async () => {
      expect((await validar({ ...VALIDO, notas: 'a'.repeat(300) })).notas).toHaveLength(300);
      expect(await mensajeDe({ ...VALIDO, notas: 'a'.repeat(301) })).toBe(
        'Las notas no pueden pasar de 300 caracteres',
      );
    });

    it('un número no es una nota válida', async () => {
      expect(await mensajeDe({ ...VALIDO, notas: 12345 })).toBe('Las notas no son válidas');
    });
  });
});
