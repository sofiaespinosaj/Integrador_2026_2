import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { CancelarServicioDto } from './cancelar-servicio.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: CancelarServicioDto }) as Promise<CancelarServicioDto>;
const falla = async (cuerpo: unknown) => {
  try {
    await validar(cuerpo);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return;
  }
  throw new Error('Se esperaba un 400');
};

describe('CancelarServicioDto (HU29: lo que el cliente vio al confirmar)', () => {
  it('el cuerpo es opcional: sin cotización = «no cotizó»', async () => {
    expect((await validar({})).cotizacion).toBeUndefined();
  });

  it('acepta la cotización con cobro y monto', async () => {
    const dto = await validar({ cotizacion: { aplicaCobro: true, monto: 8000 } });
    expect(dto.cotizacion).toMatchObject({ aplicaCobro: true, monto: 8000 });
  });

  it('acepta cobro con monto nulo («valor por definir») y sin cobro', async () => {
    expect((await validar({ cotizacion: { aplicaCobro: true, monto: null } })).cotizacion?.monto).toBeNull();
    expect((await validar({ cotizacion: { aplicaCobro: false, monto: null } })).cotizacion?.aplicaCobro).toBe(false);
  });

  it.each([
    ['monto cero (la tarifa 0 no existe)', { cotizacion: { aplicaCobro: true, monto: 0 } }],
    ['monto negativo', { cotizacion: { aplicaCobro: true, monto: -1 } }],
    ['monto en texto', { cotizacion: { aplicaCobro: true, monto: '8000' } }],
    ['monto que no es finito', { cotizacion: { aplicaCobro: true, monto: Infinity } }],
    ['bandera en texto', { cotizacion: { aplicaCobro: 'true', monto: null } }],
    ['sin la bandera', { cotizacion: { monto: null } }],
    ['sin monto (debe ser número o null)', { cotizacion: { aplicaCobro: true } }],
    ['la cotización no es un objeto', { cotizacion: 5 }],
  ])('rechaza %s', async (_caso, cuerpo) => {
    await falla(cuerpo);
  });

  it.each([
    ['un campo extra en el cuerpo', { cotizacion: { aplicaCobro: false, monto: null }, precio: 1 }],
    ['un campo extra dentro de la cotización', { cotizacion: { aplicaCobro: false, monto: null, estado: 'cancelado' } }],
    ['un cobro enviado por el cliente', { cobro: true }],
  ])('el pipe global rechaza %s (el cliente nunca fija el cobro)', async (_caso, cuerpo) => {
    await falla(cuerpo);
  });
});
