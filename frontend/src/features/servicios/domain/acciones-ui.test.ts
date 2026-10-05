import { describe, expect, it } from 'vitest';
import { botonesDetalle, clasificarErrorAccion, motivoSiNoPuedeCancelar } from './acciones-ui';
import type { Acciones } from './detalle';

const PERMITE: Acciones = { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null };
const PLAZO = 'No es posible cancelar sin penalización o cargo según la política del servicio';
const NO_EDITA = 'Este servicio ya no se puede editar';

describe('botonesDetalle', () => {
  it('con todo permitido: editar y cancelar, sin nota', () => {
    expect(botonesDetalle({ estado: 'solicitado', acciones: PERMITE })).toEqual({
      mostrarEditar: true,
      notaNoEditable: null,
      mostrarCancelar: true,
    });
  });

  it('el backend dice que no se edita: sin «Editar reserva» y el motivo tal cual como nota', () => {
    const acciones: Acciones = { puedeEditar: false, motivoNoEditar: NO_EDITA, puedeCancelar: false, motivoNoCancelar: PLAZO };
    expect(botonesDetalle({ estado: 'solicitado', acciones })).toEqual({
      mostrarEditar: false,
      notaNoEditable: NO_EDITA,
      mostrarCancelar: true,
    });
  });

  it('«Cancelar servicio» sigue visible aunque el backend no permita cancelar (al tocarlo sale la alerta)', () => {
    const acciones: Acciones = { puedeEditar: false, motivoNoEditar: NO_EDITA, puedeCancelar: false, motivoNoCancelar: PLAZO };
    expect(botonesDetalle({ estado: 'conductor_asignado', acciones }).mostrarCancelar).toBe(true);
  });

  it.each(['cancelado', 'servicio_finalizado'])('con estado «%s» no hay botones ni nota', (estado) => {
    const acciones: Acciones = { puedeEditar: false, motivoNoEditar: NO_EDITA, puedeCancelar: false, motivoNoCancelar: 'x' };
    expect(botonesDetalle({ estado, acciones })).toEqual({ mostrarEditar: false, notaNoEditable: null, mostrarCancelar: false });
  });

  it('la decisión es solo de `acciones`: el estado «solicitado» con puedeEditar falso no muestra editar', () => {
    const acciones: Acciones = { ...PERMITE, puedeEditar: false, motivoNoEditar: null };
    expect(botonesDetalle({ estado: 'solicitado', acciones }).mostrarEditar).toBe(false);
  });

  it('sin motivo del backend no se inventa una nota', () => {
    const acciones: Acciones = { ...PERMITE, puedeEditar: false, motivoNoEditar: null };
    expect(botonesDetalle({ estado: 'solicitado', acciones }).notaNoEditable).toBeNull();
  });
});

describe('motivoSiNoPuedeCancelar', () => {
  it('si el backend permite cancelar → null (se pide la confirmación)', () => {
    expect(motivoSiNoPuedeCancelar(PERMITE)).toBeNull();
  });

  it('menos de 2 h: muestra el motivo del backend tal cual', () => {
    expect(motivoSiNoPuedeCancelar({ ...PERMITE, puedeCancelar: false, motivoNoCancelar: PLAZO })).toBe(PLAZO);
  });

  it('cualquier otro motivo del backend se muestra tal cual', () => {
    const motivo = 'Este servicio ya no se puede cancelar desde la app';
    expect(motivoSiNoPuedeCancelar({ ...PERMITE, puedeCancelar: false, motivoNoCancelar: motivo })).toBe(motivo);
  });

  it('si no viene motivo, un texto genérico en español (nunca vacío)', () => {
    const texto = motivoSiNoPuedeCancelar({ ...PERMITE, puedeCancelar: false, motivoNoCancelar: null });
    expect(texto).toBe('Este servicio ya no se puede cancelar');
  });
});

describe('clasificarErrorAccion', () => {
  it.each([
    [404, 'noEncontrado'],
    [409, 'conflicto'],
    [400, 'otro'],
    [500, 'otro'],
    [null, 'otro'],
  ] as const)('el código %s → %s', (codigo, esperado) => {
    expect(clasificarErrorAccion(codigo)).toBe(esperado);
  });
});
