import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · ajuste de la captura en vertical: la silueta se centra en el área VISIBLE de la cámara (entre el encabezado y el pie) y, cuando hay
// guía o acción extra (inspección final), el pie las pone en una fila con el obturador. En horizontal y en la inspección inicial no cambia nada.
describe('CapturaAngulo en vertical', () => {
  const c = leer('./CapturaAngulo.tsx');

  it('mide el encabezado y el pie, y centra la silueta entre los dos', () => {
    expect(c).toMatch(/setAltoEncabezado\(/);
    expect(c).toMatch(/setAltoPie\(/);
    expect(c).toMatch(/top: altoEncabezado, bottom: altoPie/);
  });

  it('la silueta no pasa del alto visible', () => {
    expect(c).toMatch(/altoVisible/);
  });

  it('con guía o acción extra, el pie las pone en una fila: guía · obturador · acción', () => {
    expect(c).toMatch(/hayExtras/);
    expect(c).toMatch(/styles\.filaAcciones/);
    expect(c).toMatch(/styles\.lado/);
  });

  it('sin extras (inspección inicial) el obturador va solo, como antes', () => {
    expect(c).toMatch(/hayExtras \? \(/);
    expect(c).toMatch(/\) : \(\s*obturador\s*\)/);
  });

  it('el horizontal conserva el panel lateral', () => {
    expect(c).toContain('PANEL_LATERAL');
    expect(c).toContain('anchoPanel');
  });
});

// HU18 · ajuste de la captura en horizontal: con guía o acción extra el panel lateral es más ancho y pone guía y acciones en una fila, para
// que el obturador no se salga de la pantalla. Sin extras (inspección inicial) el panel es el de siempre.
describe('CapturaAngulo en horizontal con guía o acción extra', () => {
  const c = leer('./CapturaAngulo.tsx');

  it('el panel es más ancho solo cuando hay extras', () => {
    expect(c).toMatch(/PANEL_LATERAL_EXTRAS/);
    expect(c).toMatch(/conExtras \? PANEL_LATERAL_EXTRAS : PANEL_LATERAL/);
  });

  it('guía y acciones (excepción y linterna) van en una fila y el obturador debajo, completo', () => {
    expect(c).toMatch(/styles\.filaLateral/);
    expect(c).toMatch(/styles\.columnaAcciones/);
    expect(c).toMatch(/conExtras \? null : botonLinterna/);
  });
});

// HU18 · ajuste: en horizontal la acción extra ocupa el mismo ancho compacto que en vertical (112), pegada a la derecha, y el panel no se ensancha de más.
describe('CapturaAngulo en horizontal: acción compacta', () => {
  const c = leer('./CapturaAngulo.tsx');
  it('la columna de acciones tiene el ancho compacto de la guía (112), no se estira', () => {
    expect(c).toMatch(/columnaAcciones: \{ width: 112,/);
    expect(c).not.toMatch(/columnaAcciones: \{ flex: 1/);
  });
  it('el panel con extras mide 300', () => {
    expect(c).toMatch(/PANEL_LATERAL_EXTRAS = 300;/);
  });
});

// HU18 · la inspección INICIAL (HU13) queda exactamente como antes: el ajuste de la silueta en vertical solo se aplica con guía o acción extra.
describe('CapturaAngulo: la inspección inicial no cambia', () => {
  const c = leer('./CapturaAngulo.tsx');
  it('la silueta conserva el tamaño de siempre (260) y la posición de siempre sin extras', () => {
    expect(c).toMatch(/conExtras \? Math\.min\(260, Math\.max\(120, altoVisible \* 0\.9\)\) : 260/);
    expect(c).toMatch(/conExtras \? \{ top: altoEncabezado, bottom: altoPie \} : undefined/);
  });
  it('el encabezado y el pie solo se miden con extras', () => {
    expect(c).toMatch(/onLayout=\{conExtras \? \(e\) => setAltoEncabezado/);
    expect(c).toMatch(/onLayout=\{conExtras \? \(e\) => setAltoPie/);
  });
});
