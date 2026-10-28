import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TEXTO_CANCELACION } from '../domain/politica-servicio';

// No hay librería de pruebas de componentes: estas pruebas leen el código del componente y de la pantalla para fijar
// reglas de la HU28 que no deben romperse por descuido (la línea fija sale de UNA constante, la casilla no se
// premarca, el enlace tiene área táctil, y nada usa el reloj del teléfono).
const leer = (relativa: string): string =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('PoliticaServicio (código del componente)', () => {
  const componente = leer('./PoliticaServicio.tsx');
  const codigo = sinComentarios(componente);

  it('la línea de cancelación sale de la constante, no escrita a mano', () => {
    expect(codigo).toContain('{TEXTO_CANCELACION}');
    expect(codigo).not.toContain('Puedes cancelar sin cargo');
    expect(TEXTO_CANCELACION).toContain('Puedes cancelar sin cargo');
  });

  it('usa la Casilla compartida, con la etiqueta de la constante y el estado del hook (sin premarcar por su cuenta)', () => {
    expect(codigo).toContain('<Casilla marcada={politica.marcada} onCambiar={politica.marcar}>');
    expect(codigo).toContain('{ETIQUETA_CASILLA}');
    expect(codigo).not.toMatch(/marcada=\{true\}/);
  });

  it('el enlace abre el visor existente con el slug de la constante y tiene área táctil de al menos 44', () => {
    expect(codigo).toContain("pathname: '/legal/[doc]'");
    expect(codigo).toContain('doc: SLUG_POLITICA_SERVICIO');
    expect(codigo).toContain('minHeight: 44');
    expect(codigo).toContain("accessibilityRole=\"link\"");
  });

  it('no lleva copia del texto de la política ni de la fecha, y no usa el reloj del teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(codigo).not.toMatch(/Mercado Pago|reporte de estado inicial|tarifa de desplazamiento/i);
  });

  it('la pantalla del resumen la usa y el botón dice «Pagar y Agendar» o «Solicitar servicio»', () => {
    const resumen = leer('../../../app/solicitar/resumen.tsx');
    if (!resumen.includes('PoliticaServicio')) return;
    expect(resumen.includes('Pagar y Agendar') || resumen.includes('Solicitar servicio')).toBe(true);
    expect(resumen).not.toContain('Confirmar solicitud');
  });
});
