import { describe, expect, it } from 'vitest';
import { BANCOS_COLOMBIA, TIPOS_CUENTA } from './datosBancarios';

describe('datosBancarios (Dominio Frontend)', () => {
  it('incluye los principales bancos y billeteras digitales de Colombia', () => {
    expect(BANCOS_COLOMBIA).toContain('Bancolombia');
    expect(BANCOS_COLOMBIA).toContain('Nequi');
    expect(BANCOS_COLOMBIA).toContain('Daviplata');
    expect(BANCOS_COLOMBIA).toContain('Davivienda');
    expect(BANCOS_COLOMBIA).toContain('Banco de Bogotá');
    expect(BANCOS_COLOMBIA).toContain('Nu Colombia');
    expect(BANCOS_COLOMBIA.length).toBeGreaterThanOrEqual(15);
  });

  it('define los tipos de cuenta reglamentarios con sus etiquetas descriptivas', () => {
    const ids = TIPOS_CUENTA.map((t) => t.id);
    expect(ids).toEqual(['Ahorros', 'Corriente', 'Deposito_Bajo_Monto']);

    const etiquetaAhorros = TIPOS_CUENTA.find((t) => t.id === 'Ahorros')?.etiqueta;
    expect(etiquetaAhorros).toBe('Cuenta de Ahorros');

    const etiquetaBajoMonto = TIPOS_CUENTA.find((t) => t.id === 'Deposito_Bajo_Monto')?.etiqueta;
    expect(etiquetaBajoMonto).toContain('Nequi / Daviplata');
  });

  it('valida la regla de números de cuenta para billeteras electrónicas (celular de 10 dígitos)', () => {
    const regexCelularColombia = /^3\d{9}$/;
    expect(regexCelularColombia.test('3001234567')).toBe(true);
    expect(regexCelularColombia.test('3159876543')).toBe(true);
    // Casos inválidos
    expect(regexCelularColombia.test('2001234567')).toBe(false); // No inicia en 3
    expect(regexCelularColombia.test('300123456')).toBe(false);  // 9 dígitos
    expect(regexCelularColombia.test('30012345678')).toBe(false); // 11 dígitos
    expect(regexCelularColombia.test('300123456a')).toBe(false); // Letras
  });
});
