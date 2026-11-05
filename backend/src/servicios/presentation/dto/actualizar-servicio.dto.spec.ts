import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { ActualizarServicioDto } from './actualizar-servicio.dto.js';

const UBICACION = { direccion: 'Cra 23 # 45-12, torre 2', latitud: 5.0703, longitud: -75.5138 };

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: ActualizarServicioDto }) as Promise<ActualizarServicioDto>;
const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

describe('ActualizarServicioDto', () => {
  describe('qué acepta', () => {
    it('solo la hora', async () => {
      const dto = await validar({ fechaHoraRecogida: '2026-10-08T20:30:00.000Z' });
      expect(dto).toMatchObject({ fechaHoraRecogida: '2026-10-08T20:30:00.000Z' });
      expect(dto.direccion).toBeUndefined();
    });

    it('solo las notas (HUM4)', async () => {
      expect(await validar({ notas: 'No usar cera' })).toMatchObject({ notas: 'No usar cera' });
    });

    it('solo las indicaciones', async () => {
      expect(await validar({ indicacionesAcceso: 'En portería' })).toMatchObject({ indicacionesAcceso: 'En portería' });
    });

    it('dirección con sus coordenadas', async () => {
      expect(await validar({ ...UBICACION })).toMatchObject(UBICACION);
    });

    it('todo junto', async () => {
      const cuerpo = { ...UBICACION, fechaHoraRecogida: '2026-10-08T20:30:00.000Z', indicacionesAcceso: 'Timbre 2' };
      expect(await validar({ ...cuerpo })).toMatchObject(cuerpo);
    });

    it('recorta la dirección', async () => {
      expect((await validar({ ...UBICACION, direccion: '  Cra 5 # 8-22  ' })).direccion).toBe('Cra 5 # 8-22');
    });

    it('un cuerpo vacío pasa el DTO (el caso de uso exige al menos un dato)', async () => {
      expect(await validar({})).toEqual({});
    });
  });

  describe('indicaciones: vacío = borrar', () => {
    it.each(['', '   '])('«%s» queda como texto vacío (no como ausente)', async (texto) => {
      expect((await validar({ indicacionesAcceso: texto })).indicacionesAcceso).toBe('');
    });

    it('null también se acepta', async () => {
      expect((await validar({ indicacionesAcceso: null })).indicacionesAcceso).toBeNull();
    });

    it('más de 500 caracteres → 400', async () => {
      expect(await mensajeDe({ indicacionesAcceso: 'a'.repeat(501) })).toBe(
        'Las indicaciones no pueden pasar de 500 caracteres',
      );
    });

    it('no es texto → 400', async () => {
      expect(await mensajeDe({ indicacionesAcceso: 5 })).toBe('Las indicaciones de acceso no son válidas');
    });
  });

  describe('notas: vacío = borrar (HUM4)', () => {
    it.each(['', '   '])('«%s» queda como texto vacío (no como ausente)', async (texto) => {
      expect((await validar({ notas: texto })).notas).toBe('');
    });

    it('null también se acepta', async () => {
      expect((await validar({ notas: null })).notas).toBeNull();
    });

    it('más de 300 caracteres → 400', async () => {
      expect(await mensajeDe({ notas: 'a'.repeat(301) })).toBe(
        'Las notas no pueden pasar de 300 caracteres',
      );
    });

    it('no es texto → 400', async () => {
      expect(await mensajeDe({ notas: 5 })).toBe('Las notas no son válidas');
    });

    it('texto válido se acepta y recorta extremos', async () => {
      expect(await validar({ notas: '  No usar silicona en llantas  ' })).toMatchObject({
        notas: 'No usar silicona en llantas',
      });
    });
  });

  describe('la dirección y su ubicación van juntas', () => {
    it('dirección sin coordenadas → 400', async () => {
      expect(await mensajeDe({ direccion: UBICACION.direccion })).toBe(
        'Para cambiar la dirección envía también la ubicación',
      );
    });

    it('dirección con solo una coordenada → 400', async () => {
      expect(await mensajeDe({ direccion: UBICACION.direccion, latitud: 5.07 })).toBe(
        'Para cambiar la dirección envía también la ubicación',
      );
    });

    it('coordenadas sin dirección → 400', async () => {
      expect(await mensajeDe({ latitud: 5.07, longitud: -75.5 })).toBe(
        'Para cambiar la dirección envía también la ubicación',
      );
    });

    it('una coordenada sola → 400', async () => {
      expect(await mensajeDe({ longitud: -75.5 })).toBe('Para cambiar la dirección envía también la ubicación');
    });

    it.each([
      ['demasiado corta', 'Cra', 'La dirección debe tener entre 5 y 200 caracteres'],
      ['demasiado larga', 'a'.repeat(201), 'La dirección debe tener entre 5 y 200 caracteres'],
      ['solo espacios', '     ', 'La dirección es obligatoria'],
    ])('dirección %s → 400', async (_caso, direccion, mensaje) => {
      expect(await mensajeDe({ ...UBICACION, direccion })).toBe(mensaje);
    });

    it.each([
      ['latitud fuera de rango', { latitud: 91 }],
      ['longitud fuera de rango', { longitud: -181 }],
      ['latitud no numérica', { latitud: '5.07' }],
      ['longitud NaN', { longitud: Number.NaN }],
      ['latitud infinita', { latitud: Number.POSITIVE_INFINITY }],
    ])('%s → «La ubicación no es válida»', async (_caso, cambio) => {
      expect(await mensajeDe({ ...UBICACION, ...cambio })).toBe('La ubicación no es válida');
    });
  });

  describe('fecha y hora', () => {
    it.each(['2026-10-08', '2026-10-08T15:30:00-05:00', 'mañana', 5, '2026-10-08T20:30:00'])(
      '«%s» → 400',
      async (valor) => {
        expect(await mensajeDe({ fechaHoraRecogida: valor })).toBe('La fecha y hora no son válidas');
      },
    );
  });

  describe('lo que el cliente no puede mandar', () => {
    it('precio → 400 «El campo "precio" no está permitido»', async () => {
      expect(await mensajeDe({ ...UBICACION, precio: 1 })).toBe('El campo "precio" no está permitido');
    });

    it.each([
      'estado',
      'vehiculoId',
      'tipoLavadoId',
      'clienteId',
      'id',
      'conductorId',
      'lavaderoId',
      'direccionEntrega',
      'canceladoAt',
      'role',
    ])('%s → 400 por campo no permitido', async (campo) => {
      expect(await mensajeDe({ indicacionesAcceso: 'x', [campo]: 'x' })).toBe(
        `El campo "${campo}" no está permitido`,
      );
    });
  });
});
