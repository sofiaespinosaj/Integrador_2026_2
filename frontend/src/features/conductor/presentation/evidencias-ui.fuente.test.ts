import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU16 · FASE 1 (rojo): errores visibles y recuperables, y contrato archivoPath / urlFirmada.
describe('UI de evidencias de lavado', () => {
  const pantalla = leer('./PantallaDetalleServicioConductor.tsx');
  const visor = leer('./ModalVisorEvidencias.tsx');
  const api = leer('../infrastructure/conductor-lavadero.api.ts');

  it('no traga el error de consultarEvidenciasLavado con .catch(() => {})', () => {
    expect(pantalla).not.toMatch(/consultarEvidenciasLavado\([^)]*\)[\s\S]{0,80}\.catch\(\(\) => \{\}\)/);
  });

  it('mantiene un estado de error de evidencias con botón de reintento visible', () => {
    expect(pantalla).toContain('errorEvidencias');
    expect(pantalla).toContain('cargarEvidencias');
    expect(pantalla).toContain('Reintentar');
    expect(pantalla).toContain('accessibilityLabel="Reintentar cargar evidencias"');
  });

  it('la galería y el visor muestran urlFirmada, no archivoUrl', () => {
    expect(pantalla).not.toContain('archivoUrl');
    expect(visor).not.toContain('archivoUrl');
    expect(pantalla).toContain('urlFirmada');
    expect(visor).toContain('urlFirmada');
  });

  it('el modelo EvidenciaLavadoItem expone archivoPath y urlFirmada, sin archivoUrl', () => {
    expect(api).not.toContain('archivoUrl');
    expect(api).toMatch(/urlFirmada\??:\s*string/);
  });
});
