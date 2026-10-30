import { describe, expect, it } from 'vitest';
import {
  cambiarTipoPersona,
  datosPagadorIniciales,
  datosPagoReq,
  destinoPagoCompletado,
  validarDatosPagadorPSE,
  type DatosPagadorPSE,
} from './pagos';

const VALIDOS: DatosPagadorPSE = {
  fullname: 'Ana María Pérez',
  email: 'ana@correo.test',
  documentType: 'CedulaDeCiudadania',
  documentNumber: '1000000000',
  phone: '3000000000',
  address: 'Calle 1 # 2-3',
  personType: 'person',
  bank: '1007',
};

describe('validarDatosPagadorPSE', () => {
  it('acepta datos completos', () => {
    expect(validarDatosPagadorPSE(VALIDOS)).toEqual({ valido: true });
  });

  it.each([
    [{ bank: '' }, 'entidad financiera'],
    [{ bank: '0' }, 'entidad financiera'],
    [{ fullname: 'Ana 123' }, 'letras y espacios'],
    [{ fullname: 'a'.repeat(61) }, 'letras y espacios'],
    [{ email: 'ana@' }, 'correo'],
    [{ documentNumber: '1234' }, 'entre 5 y 15 dígitos'],
    [{ documentNumber: '1'.repeat(16) }, 'entre 5 y 15 dígitos'],
    [{ documentNumber: '10-20-30' }, 'entre 5 y 15 dígitos'],
    [{ phone: '300123456' }, '10 dígitos'],
    [{ address: '' }, 'dirección es obligatoria'],
    [{ address: 'x'.repeat(61) }, 'dirección es obligatoria'],
  ])('rechaza %j', (cambio, mensaje) => {
    const resultado = validarDatosPagadorPSE({ ...VALIDOS, ...cambio });
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain(mensaje);
  });
});

describe('datosPagadorIniciales', () => {
  it('toma el perfil y deja vacío lo que falte (no inventa valores)', () => {
    expect(datosPagadorIniciales(null, '')).toEqual({
      fullname: '',
      email: '',
      documentType: 'CedulaDeCiudadania',
      documentNumber: '',
      phone: '',
      address: '',
      personType: 'person',
      bank: '',
    });
  });

  it('limpia el perfil: nombre compuesto, celular sin indicativo y dirección a 60 caracteres', () => {
    const datos = datosPagadorIniciales(
      { names: ' Ana ', lastNames: 'Pérez', email: 'ana@correo.test', documentNumber: '1.000.000.000', telefono: '+57 300 000 0000' },
      'x'.repeat(70),
    );
    expect(datos.fullname).toBe('Ana Pérez');
    expect(datos.documentNumber).toBe('1000000000');
    expect(datos.phone).toBe('3000000000');
    expect(datos.address).toHaveLength(60);
  });
});

describe('cambiarTipoPersona', () => {
  it('jurídica cambia persona y documento a la vez (NIT)', () => {
    expect(cambiarTipoPersona(VALIDOS, 'company')).toEqual({ ...VALIDOS, personType: 'company', documentType: 'NIT' });
  });

  it('natural desde NIT vuelve a cédula; con otro documento lo conserva', () => {
    const juridica = cambiarTipoPersona(VALIDOS, 'company');
    expect(cambiarTipoPersona(juridica, 'person')).toEqual({ ...VALIDOS, personType: 'person', documentType: 'CedulaDeCiudadania' });
    const pasaporte: DatosPagadorPSE = { ...VALIDOS, documentType: 'Pasaporte' };
    expect(cambiarTipoPersona(pasaporte, 'person').documentType).toBe('Pasaporte');
  });
});

describe('datosPagoReq', () => {
  it('Bre-B solo manda el método', () => {
    expect(datosPagoReq('breb', VALIDOS)).toEqual({ metodoPago: 'breb' });
  });

  it('PSE manda el formulario recortado', () => {
    expect(datosPagoReq('pse', { ...VALIDOS, email: ' ana@correo.test ' })).toEqual({
      metodoPago: 'pse',
      bancoCodigo: '1007',
      personType: 'person',
      documentType: 'CedulaDeCiudadania',
      numeroDocumento: '1000000000',
      fullname: 'Ana María Pérez',
      email: 'ana@correo.test',
      telefono: '3000000000',
      address: 'Calle 1 # 2-3',
    });
  });
});

describe('destinoPagoCompletado', () => {
  const ID = '11111111-1111-4111-8111-111111111111';

  it('con un flujo de pago abierto vuelve atrás (ese flujo consulta el estado)', () => {
    expect(destinoPagoCompletado(true, ID)).toBe('atras');
  });

  it('con la app abierta desde cero va al detalle del servicio', () => {
    expect(destinoPagoCompletado(false, ID)).toBe(`/servicios/${ID}`);
  });

  it('un servicioId que no es un uuid no se usa en la navegación', () => {
    expect(destinoPagoCompletado(false, '../cuenta')).toBe('/');
    expect(destinoPagoCompletado(false)).toBe('/');
  });
});
