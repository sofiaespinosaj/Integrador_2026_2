import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, reducirSubida, type EstadoSubida } from './subida';

// HU13 · T43 · RF-46. Máquina de estados de UNA toma en la pantalla: preparando → subiendo → listo | error. La foto preparada y la
// claveToma se conservan en el error para reintentar sin volver a fotografiar (y sin cambiar la clave).
const FOTO = { uri: 'file:///a.jpg', ancho: 1600, alto: 900 };
const aplicar = (acciones: Parameters<typeof reducirSubida>[1][], desde: EstadoSubida = ESTADO_INICIAL) =>
  acciones.reduce((e, a) => reducirSubida(e, a), desde);

describe('reducirSubida', () => {
  it('estado inicial: nada en curso', () => {
    expect(ESTADO_INICIAL).toEqual({ fase: 'inactiva', foto: null, claveToma: null, intento: 0, error: null, toma: null });
  });

  it('camino feliz', () => {
    const e = aplicar([
      { tipo: 'capturada', claveToma: 'k-1' },
      { tipo: 'preparada', foto: FOTO },
      { tipo: 'subiendo' },
      { tipo: 'subida_ok', toma: { id: 'f1' } as never },
    ]);
    expect(e).toMatchObject({ fase: 'lista', claveToma: 'k-1', foto: FOTO, error: null, toma: { id: 'f1' } });
  });

  it('cada captura NUEVA trae una clave nueva y limpia el estado anterior', () => {
    const e = aplicar(
      [
        { tipo: 'capturada', claveToma: 'k-1' },
        { tipo: 'preparada', foto: FOTO },
        { tipo: 'subiendo' },
        { tipo: 'subida_ok', toma: { id: 'f1' } as never },
        { tipo: 'capturada', claveToma: 'k-2' },
      ],
    );
    expect(e).toEqual({ ...ESTADO_INICIAL, fase: 'preparando', claveToma: 'k-2' });
  });

  it('un error al subir CONSERVA la foto y la misma clave para reintentar', () => {
    const e = aplicar([
      { tipo: 'capturada', claveToma: 'k-1' },
      { tipo: 'preparada', foto: FOTO },
      { tipo: 'subiendo' },
      { tipo: 'error', mensaje: 'Sin conexión', codigo: 'SIN_CONEXION', reintentable: true },
    ]);
    expect(e).toMatchObject({ fase: 'error', foto: FOTO, claveToma: 'k-1', error: { mensaje: 'Sin conexión', codigo: 'SIN_CONEXION', reintentable: true } });
  });

  it('reintentar vuelve a «subiendo» con la misma foto y clave, y cuenta el intento', () => {
    const conError = aplicar([
      { tipo: 'capturada', claveToma: 'k-1' },
      { tipo: 'preparada', foto: FOTO },
      { tipo: 'subiendo' },
      { tipo: 'error', mensaje: 'x', codigo: 'SIN_CONEXION', reintentable: true },
    ]);
    const e = reducirSubida(conError, { tipo: 'subiendo' });
    expect(e).toMatchObject({ fase: 'subiendo', foto: FOTO, claveToma: 'k-1', error: null, intento: 2 });
  });

  it('un error de preparación no tiene foto: hay que volver a fotografiar', () => {
    const e = aplicar([
      { tipo: 'capturada', claveToma: 'k-1' },
      { tipo: 'error', mensaje: 'No pudimos preparar la foto. Vuelve a tomarla.', codigo: 'PREPARACION', reintentable: false },
    ]);
    expect(e).toMatchObject({ fase: 'error', foto: null, error: { reintentable: false } });
  });

  it('descartar la toma local limpia todo', () => {
    const e = aplicar([{ tipo: 'capturada', claveToma: 'k-1' }, { tipo: 'preparada', foto: FOTO }, { tipo: 'reiniciar' }]);
    expect(e).toEqual(ESTADO_INICIAL);
  });

  it('ignora «subida_ok» y «error» que llegan sin una subida en curso (respuestas tardías de una captura anterior)', () => {
    const e = reducirSubida(ESTADO_INICIAL, { tipo: 'subida_ok', toma: { id: 'f9' } as never });
    expect(e).toEqual(ESTADO_INICIAL);
    expect(reducirSubida(ESTADO_INICIAL, { tipo: 'error', mensaje: 'x', codigo: 'X', reintentable: false })).toEqual(ESTADO_INICIAL);
  });

  it('una respuesta tardía de OTRA clave no pisa la captura actual', () => {
    const actual = aplicar([{ tipo: 'capturada', claveToma: 'k-2' }, { tipo: 'preparada', foto: FOTO }, { tipo: 'subiendo' }]);
    const e = reducirSubida(actual, { tipo: 'subida_ok', toma: { id: 'f1' } as never, claveToma: 'k-1' });
    expect(e).toEqual(actual);
  });

  it('no muta el estado anterior', () => {
    const antes = aplicar([{ tipo: 'capturada', claveToma: 'k-1' }]);
    const copia = structuredClone(antes);
    reducirSubida(antes, { tipo: 'preparada', foto: FOTO });
    expect(antes).toEqual(copia);
  });
});
