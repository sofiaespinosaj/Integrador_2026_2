import { describe, expect, it } from 'vitest';
import type { ServicioDetalle } from './detalle';
import { datosTarjeta, etiquetaVehiculoDeServicio, filasDetalle, UTC_OFFSET_COLOMBIA_MINUTOS } from './tarjeta';

// Fila real capturada en T24 (contrato del backend).
const REAL: ServicioDetalle = {
  id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
  estado: 'solicitado',
  tipoLavado: { id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'ea284f73-559e-4e84-9b32-32666d0a1d96', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
  indicacionesAcceso: 'En portería',
  creadoAt: '2026-10-05T01:24:32.250Z',
  acciones: { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null },
};

describe('etiquetaVehiculoDeServicio', () => {
  it('marca, línea y placa', () => {
    expect(etiquetaVehiculoDeServicio(REAL.vehiculo)).toBe('RENAULT LOGAN · ABC123');
  });

  it('sin línea o sin marca no deja espacios sobrantes', () => {
    expect(etiquetaVehiculoDeServicio({ ...REAL.vehiculo, linea: '' })).toBe('RENAULT · ABC123');
    expect(etiquetaVehiculoDeServicio({ ...REAL.vehiculo, marca: '  ' })).toBe('LOGAN · ABC123');
  });

  it('solo con la placa', () => {
    expect(etiquetaVehiculoDeServicio({ id: 'v', placa: 'ABC123', marca: '', linea: '' })).toBe('ABC123');
  });

  it('sin datos del vehículo no pinta separadores', () => {
    expect(etiquetaVehiculoDeServicio({ id: 'v', placa: '', marca: '', linea: '' })).toBe('');
  });
});

describe('datosTarjeta', () => {
  it('muestra vehículo, tipo, fecha y hora de Colombia, dirección y estado en español', () => {
    expect(datosTarjeta(REAL)).toEqual({
      estado: 'Solicitado',
      tipoLavado: 'Lavado Premium',
      vehiculo: 'RENAULT LOGAN · ABC123',
      fechaHora: 'jue 8 oct · 3:30 p. m.',
      direccion: 'cra 5 # 8 -22',
    });
  });

  it('la hora se muestra en UTC-5 fijo, sin depender del reloj ni de la zona del teléfono', () => {
    expect(UTC_OFFSET_COLOMBIA_MINUTOS).toBe(-300);
    expect(datosTarjeta({ ...REAL, fechaHoraRecogida: '2026-10-08T12:00:00.000Z' }).fechaHora).toBe('jue 8 oct · 7:00 a. m.');
    expect(datosTarjeta({ ...REAL, fechaHoraRecogida: '2026-10-09T02:30:00.000Z' }).fechaHora).toBe('jue 8 oct · 9:30 p. m.');
  });

  it('nombra los demás estados y deja tal cual uno desconocido', () => {
    expect(datosTarjeta({ ...REAL, estado: 'cancelado' }).estado).toBe('Cancelado');
    expect(datosTarjeta({ ...REAL, estado: 'conductor_asignado' }).estado).toBe('Conductor asignado');
    expect(datosTarjeta({ ...REAL, estado: 'estado_nuevo' }).estado).toBe('estado_nuevo');
  });

  it('nunca incluye coordenadas', () => {
    const texto = JSON.stringify(datosTarjeta(REAL));
    for (const clave of ['latitud', 'longitud']) expect(texto).not.toContain(clave);
  });
});

describe('filasDetalle', () => {
  it('estado, tipo, precio, vehículo, dirección, recogida e indicaciones', () => {
    expect(filasDetalle(REAL)).toEqual([
      { etiqueta: 'Estado', valor: 'Solicitado' },
      { etiqueta: 'Tipo de lavado', valor: 'Lavado Premium' },
      { etiqueta: 'Precio', valor: '$ 60.000' },
      { etiqueta: 'Vehículo', valor: 'RENAULT LOGAN · ABC123' },
      { etiqueta: 'Dirección de recogida', valor: 'cra 5 # 8 -22' },
      { etiqueta: 'Fecha y hora de recogida', valor: 'jue 8 oct · 3:30 p. m.' },
      { etiqueta: 'Indicaciones de acceso', valor: 'En portería' },
    ]);
  });

  it('sin indicaciones no agrega la fila', () => {
    const etiquetas = filasDetalle({ ...REAL, indicacionesAcceso: null }).map((f) => f.etiqueta);
    expect(etiquetas).not.toContain('Indicaciones de acceso');
  });

  it('con notas agrega la fila de recomendaciones especiales (HUM4)', () => {
    const filas = filasDetalle({ ...REAL, notas: 'Cuidado con retrovisor' });
    expect(filas).toContainEqual({ etiqueta: 'Recomendaciones especiales', valor: 'Cuidado con retrovisor' });
  });

  it('sin notas no agrega la fila de recomendaciones especiales (HUM4)', () => {
    const etiquetas = filasDetalle({ ...REAL, notas: null }).map((f) => f.etiqueta);
    expect(etiquetas).not.toContain('Recomendaciones especiales');
  });

  it('un precio inválido nunca se pinta como NaN', () => {
    const fila = filasDetalle({ ...REAL, precio: Number.NaN }).find((f) => f.etiqueta === 'Precio');
    expect(fila?.valor).toBe('Precio no disponible');
  });
});
