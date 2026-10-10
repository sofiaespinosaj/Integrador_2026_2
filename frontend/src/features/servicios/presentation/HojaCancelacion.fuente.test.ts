import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No hay librería de pruebas de componentes: este contrato lee el código de la hoja de cancelación (HU29) y de la pantalla
// para fijar reglas que no deben romperse por descuido.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('HojaCancelacion (código del componente)', () => {
  const codigo = sinComentarios(leer('./HojaCancelacion.tsx'));

  it('colores y tipografía salen del tema: ningún hexadecimal ni fontSize escrito a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).toContain("from '@/core/ui/tema'");
    expect(codigo).toContain('tipografia.');
    expect(codigo).toContain('colores.');
    expect(codigo).not.toMatch(/fontSize\s*:/);
  });

  it('«Volver» es el botón preferido (primario) y «Sí, cancelar» es el destructivo, no el predeterminado', () => {
    expect(codigo).toMatch(/<Boton\s+texto="Volver"/);
    const volver = codigo.slice(codigo.indexOf('texto="Volver"'));
    expect(volver.slice(0, 120)).not.toContain('secundario');
    expect(codigo).toContain('Sí, cancelar');
    expect(codigo).toContain('colores.error');
    // «Volver» aparece antes que «Sí, cancelar»: es lo primero que alcanza el lector de pantalla.
    expect(codigo.indexOf('texto="Volver"')).toBeLessThan(codigo.indexOf('Sí, cancelar'));
  });

  it('objetivos táctiles de al menos 44 dp', () => {
    expect(codigo).toMatch(/minHeight:\s*(44|48|54)/);
  });

  it('no usa el reloj del teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('tiene estado de carga y de error con «Reintentar»', () => {
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
    expect(codigo).toContain("fase === 'error'");
    expect(codigo).toContain("fase === 'cargando'");
  });

  it('protege contra el doble toque con una referencia (el estado tarda un ciclo en reflejarse)', () => {
    expect(codigo).toMatch(/enviando\s*=\s*useRef/);
    expect(codigo).toMatch(/if\s*\(enviando\.current\)\s*return/);
  });

  it('los textos salen del dominio y no hay cifras de ejemplo ni montos escritos a mano', () => {
    expect(codigo).toContain('textoTiempoRestante');
    expect(codigo).toContain('textoCosto');
    expect(codigo).toContain('textoSinCostoHasta');
    expect(codigo).not.toMatch(/\$\s?\d/);
    expect(codigo).not.toMatch(/\b\d{2,}\s?(min|h)\b/);
  });

  it('envía lo cotizado (no recalcula el cobro) y trata el 409 con el hook', () => {
    expect(codigo).toContain('cancelarServicio(servicioId, estado.cotizacion)');
    expect(codigo).toContain('manejarErrorCancelar');
  });

  it('cierra con el botón de atrás del sistema', () => {
    expect(codigo).toContain('onRequestClose');
  });
});

describe('pantalla de detalle (HU29)', () => {
  const codigo = sinComentarios(leer('../../../app/(app)/servicios/[id]/index.tsx'));

  it('abre la hoja en lugar de la alerta «¿Seguro que quieres cancelar?»', () => {
    expect(codigo).toContain('<HojaCancelacion');
    expect(codigo).not.toContain('¿Seguro que quieres cancelar?');
  });

  it('ya no envía la cancelación por su cuenta: lo hace la hoja', () => {
    expect(codigo).not.toContain('cancelarServicio(');
  });
});
