import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

describe('ModalVisorEvidencias', () => {
  const codigo = leer('./ModalVisorEvidencias.tsx');

  it('exporta el componente ModalVisorEvidencias y su interfaz de props', () => {
    expect(codigo).toContain('export function ModalVisorEvidencias');
    expect(codigo).toContain('export interface ModalVisorEvidenciasProps');
  });

  it('recibe la lista de evidencias, índice inicial, visibilidad y callback onCerrar', () => {
    expect(codigo).toContain('evidencias: EvidenciaLavadoItem[];');
    expect(codigo).toContain('indiceInicial?: number;');
    expect(codigo).toContain('visible: boolean;');
    expect(codigo).toContain('onCerrar: () => void;');
  });

  it('distingue entre fotografías y videos cargados', () => {
    expect(codigo).toContain("evidenciaActual.tipo === 'video'");
    expect(codigo).toContain('<WebView');
    expect(codigo).toContain('<Image');
  });

  it('cuenta con controles de navegación (anterior y siguiente) y botón de cierre', () => {
    expect(codigo).toContain('irAnterior');
    expect(codigo).toContain('irSiguiente');
    expect(codigo).toContain('chevron-left');
    expect(codigo).toContain('chevron-right');
    expect(codigo).toContain('onRequestClose={onCerrar}');
  });

  it('muestra el contador dinámico de evidencia actual sobre el total', () => {
    expect(codigo).toContain('{indiceActual + 1} de {total}');
  });
});
