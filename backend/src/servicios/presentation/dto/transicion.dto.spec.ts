import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { TransicionDto } from './transicion.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) => pipe.transform(cuerpo, { type: 'body', metatype: TransicionDto }) as Promise<TransicionDto>;
const mensajeDe = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Se esperaba un 400');
};

const BASE = { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' };

describe('TransicionDto', () => {
  it('acepta solo los dos estados', async () => {
    expect(await validar(BASE)).toMatchObject(BASE);
  });

  it('recorta el motivo y acepta el conductor al asignar', async () => {
    const dto = await validar({
      estadoEsperado: 'solicitado',
      estadoDestino: 'conductor_asignado',
      motivo: '  Motivo suficientemente largo  ',
      conductorId: '44444444-4444-4444-8444-444444444444',
    });
    expect(dto.motivo).toBe('Motivo suficientemente largo');
    expect(dto.conductorId).toBe('44444444-4444-4444-8444-444444444444');
  });

  it.each([
    ['sin estados', {}, 'El estado actual no es válido'],
    ['un estado que no existe', { ...BASE, estadoDestino: 'aprobado' }, 'El estado de destino no es válido'],
    ['un motivo que no es texto', { ...BASE, motivo: 5 }, 'El motivo no es válido'],
    ['un motivo de más de 1000 caracteres', { ...BASE, motivo: 'a'.repeat(1001) }, 'El motivo no puede pasar de 500 caracteres'],
    ['un conductor que no es uuid', { ...BASE, conductorId: 'x' }, 'El conductor no es válido'],
  ])('rechaza %s', async (_caso, cuerpo, mensaje) => {
    expect(await mensajeDe(cuerpo)).toBe(mensaje);
  });

  it.each(['actor', 'rol', 'hora'])('rechaza el campo «%s» (no viene del cliente)', async (campo) => {
    expect(await mensajeDe({ ...BASE, [campo]: 'x' })).toBe(`El campo "${campo}" no está permitido`);
  });
});
