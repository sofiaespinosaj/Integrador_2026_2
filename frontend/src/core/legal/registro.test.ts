import { describe, expect, it } from 'vitest';
import type { TipoDocumento } from './documentos';
import { aceptoTodo, DOCUMENTOS_REGISTRO } from './registro';

const marcadas = (...tipos: TipoDocumento[]) => new Set(tipos);

describe('casillas del registro por rol (RF-08)', () => {
  it('cliente: términos y política de datos; conductor: además antecedentes y sus propios términos', () => {
    expect(DOCUMENTOS_REGISTRO.cliente).toEqual(['terminos', 'privacidad']);
    expect(DOCUMENTOS_REGISTRO.conductor).toEqual(['terminos_conductor', 'privacidad', 'antecedentes']);
  });

  it('sin rol no se puede continuar', () => {
    expect(aceptoTodo(null, marcadas('terminos', 'privacidad'))).toBe(false);
  });

  it('cliente solo continúa con sus 2 casillas', () => {
    expect(aceptoTodo('cliente', marcadas('terminos'))).toBe(false);
    expect(aceptoTodo('cliente', marcadas('terminos', 'privacidad'))).toBe(true);
  });

  it('conductor necesita sus 3 casillas; los términos de cliente no cuentan', () => {
    expect(aceptoTodo('conductor', marcadas('terminos', 'privacidad', 'antecedentes'))).toBe(false);
    expect(aceptoTodo('conductor', marcadas('terminos_conductor', 'privacidad'))).toBe(false);
    expect(aceptoTodo('conductor', marcadas('terminos_conductor', 'privacidad', 'antecedentes'))).toBe(true);
  });
});
