import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('PantallaDatosBancarios (HU40)', () => {
  const codigo = sinComentarios(leer('./PantallaDatosBancarios.tsx'));

  it('no almacena ni expone el número de cuenta descifrado plano', () => {
    // Debe usar la máscara existente recibida del servidor
    expect(codigo).toContain('setMascaraExistente(res.numero_cuenta_mascara');
    expect(codigo).toContain("setNumeroCuenta('')");
    expect(codigo).not.toContain('res.numero_cuenta;');
  });

  it('permite seleccionar PDF, JPEG y PNG en el selector de documentos', () => {
    expect(codigo).toMatch(/type:\s*\[\s*['"]application\/pdf['"],\s*['"]image\/jpeg['"],\s*['"]image\/png['"]\s*\]/);
    expect(codigo).toContain('copyToCacheDirectory: true');
  });

  it('valida el límite máximo de tamaño de archivo a 5 MB', () => {
    expect(codigo).toContain('5 * 1024 * 1024');
    expect(codigo).toContain('Archivo demasiado grande');
  });

  it('valida que cuentas Nequi y Daviplata inicien en 3 con 10 dígitos numéricos', () => {
    expect(codigo).toContain('/^3\\d{9}$/');
    expect(codigo).toMatch(/banco === 'Nequi' \|\| banco === 'Daviplata'/);
  });

  it('valida coincidencia entre número de cuenta y confirmación antes de guardar', () => {
    expect(codigo).toContain('numeroCuenta === confirmacionCuenta');
  });

  it('cuenta con accesibilidad adecuada en botones y selectores', () => {
    expect(codigo).toContain('accessibilityRole="button"');
    expect(codigo).toContain('accessibilityLabel=');
  });
});

describe('TarjetaDatosBancarios (HU40)', () => {
  const codigo = sinComentarios(leer('./TarjetaDatosBancarios.tsx'));

  it('muestra la cuenta únicamente con la máscara registrada (ej: ••••1234)', () => {
    expect(codigo).toContain('datos.numero_cuenta_mascara');
    expect(codigo).not.toContain('datos.numero_cuenta}');
  });

  it('gestiona los estados aprobado y pendiente / revisión', () => {
    expect(codigo).toContain("'aprobado'");
    expect(codigo).toContain('Cuenta Bancaria Aprobada');
    expect(codigo).toContain('Pendiente de Aprobación');
  });

  it('incluye enlace navegable para registrar o actualizar los datos bancarios', () => {
    expect(codigo).toContain("'/datos-bancarios'");
    expect(codigo).toContain('accessibilityRole="button"');
  });
});
