import { BadRequestException } from '@nestjs/common';
import { crearValidationPipe } from '../../../common/validation.js';
import { CrearServicioConPagoDto } from '../../../servicios/presentation/dto/crear-servicio-con-pago.dto.js';
import { DatosPagoDto } from './datos-pago.dto.js';

const pipe = crearValidationPipe();
const validar = (cuerpo: unknown, metatype: new () => object = DatosPagoDto) =>
  pipe.transform(cuerpo, { type: 'body', metatype });

const VALIDO = {
  metodoPago: 'pse',
  bancoCodigo: '1007',
  personType: 'person',
  documentType: 'CedulaDeCiudadania',
  numeroDocumento: '1000000000',
  fullname: 'Ana María Pérez',
  email: 'ana@correo.test',
  telefono: '3000000000',
  address: 'Calle 1 # 2-3',
};

describe('DatosPagoDto', () => {
  it('acepta datos completos y recorta espacios', async () => {
    const dto = (await validar({ ...VALIDO, email: ' ana@correo.test ' })) as DatosPagoDto;
    expect(dto.email).toBe('ana@correo.test');
  });

  it('solo el método es obligatorio (el resto sale del perfil)', async () => {
    await expect(validar({ metodoPago: 'breb' })).resolves.toBeDefined();
  });

  it.each([
    [{ metodoPago: 'efectivo' }, 'El método de pago debe ser "pse" o "breb"'],
    [{ ...VALIDO, email: 'no-es-correo' }, 'El correo electrónico no es válido'],
    [{ ...VALIDO, telefono: '300123' }, 'El celular debe tener 10 dígitos'],
    [{ ...VALIDO, numeroDocumento: '10-20' }, 'El número de documento debe tener entre 5 y 15 dígitos'],
    [{ ...VALIDO, fullname: 'Ana 123' }, 'El nombre del titular solo debe contener letras y espacios'],
    [{ ...VALIDO, address: 'x'.repeat(61) }, 'La dirección de facturación admite máximo 60 caracteres'],
    [{ ...VALIDO, bancoCodigo: "1' OR 1=1" }, 'El banco seleccionado no es válido'],
    [{ ...VALIDO, urlRetorno: 'https://otro.sitio' }, 'El campo "urlRetorno" no está permitido'],
  ])('rechaza %j', async (cuerpo, mensaje) => {
    await expect(validar(cuerpo)).rejects.toThrow(new BadRequestException(mensaje));
  });
});

describe('CrearServicioConPagoDto', () => {
  const SERVICIO = {
    id: '11111111-1111-4111-8111-111111111111',
    tipoLavadoId: '22222222-2222-4222-8222-222222222222',
    vehiculoId: '33333333-3333-4333-8333-333333333333',
    direccion: 'Calle 100 # 15-20, Manizales',
    latitud: 5.06,
    longitud: -75.51,
    fechaHoraRecogida: '2026-10-30T14:00:00.000Z',
  };

  it('exige el objeto `pago` y lo valida por dentro', async () => {
    await expect(validar(SERVICIO, CrearServicioConPagoDto)).rejects.toThrow('Los datos del pago son obligatorios');
    await expect(validar({ ...SERVICIO, pago: { metodoPago: 'x' } }, CrearServicioConPagoDto)).rejects.toThrow(
      'El método de pago debe ser "pse" o "breb"',
    );
    const dto = (await validar({ ...SERVICIO, pago: VALIDO }, CrearServicioConPagoDto)) as CrearServicioConPagoDto;
    expect(dto.pago).toBeInstanceOf(DatosPagoDto);
  });

  it('sigue sin dejar colar campos como el precio', async () => {
    await expect(validar({ ...SERVICIO, precio: 1, pago: VALIDO }, CrearServicioConPagoDto)).rejects.toThrow(
      'El campo "precio" no está permitido',
    );
  });
});
