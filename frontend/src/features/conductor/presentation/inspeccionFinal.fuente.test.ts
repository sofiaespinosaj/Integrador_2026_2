import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T33 · RH18-56, RH18-91, CA-22. La tarjeta ofrece la inspección final y el botón «Confirmar Entrega del Vehículo» FALLA CERRADO.
describe('tarjeta del conductor', () => {
  const modulo = leer('./ModuloServiciosAsignados.tsx');
  const panel = leer('./PanelConductor.tsx');

  it('el módulo pasa el avance de la final a accionesDeTarjeta y abre la pantalla de la final', () => {
    expect(modulo).toMatch(/avanceFinal\?: AvanceFinalTarjeta \| null/);
    expect(modulo).toMatch(/onPressInspeccionFinal\?: \(\) => void/);
    expect(modulo).toMatch(/accionesDeTarjeta\(servicioActivo\.estado, avanceInspeccion \?\? null, reporteTarjeta \?\? null, avanceFinal \?\? null\)/);
    expect(modulo).toMatch(/accion\.destino === 'inspeccion_final'/);
  });

  it('el panel consulta el avance de la final, abre su pantalla con un solo toque y se lo pasa a la tarjeta', () => {
    expect(panel).toMatch(/useAvanceInspeccionFinal\(servicioActivo\?\.id \?\? null, servicioActivo\?\.estado \?\? null\)/);
    expect(panel).toMatch(/destinoDeInspeccionFinal\(servicioActivo\)/);
    expect(panel).toMatch(/avanceFinal=\{/);
    expect(panel).toMatch(/onPressInspeccionFinal=\{/);
  });
});

describe('botón «Confirmar Entrega del Vehículo» (falla cerrado)', () => {
  const detalle = leer('./PantallaDetalleServicioConductor.tsx');

  it('comprueba la inspección final con el hook y decide con estadoBotonEntrega', () => {
    expect(detalle).toMatch(/useAvanceInspeccionFinal\(/);
    expect(detalle).toMatch(/estadoBotonEntrega\(/);
    expect(detalle).toMatch(/accionSiguiente\?\.estadoDestino === 'vehiculo_entregado'/);
  });

  it('el botón queda deshabilitado y el toque no avanza si la entrega no está habilitada', () => {
    expect(detalle).toMatch(/disabled=\{cargando \|\| entregaBloqueada\}/);
    expect(detalle).toMatch(/if \(entregaBloqueada\) return;/);
  });

  it('explica el motivo y ofrece «Reintentar» o ir a la inspección final', () => {
    expect(detalle).toMatch(/entrega\.motivo/);
    expect(detalle).toMatch(/entrega\.accion === 'reintentar'/);
    expect(detalle).toMatch(/entrega\.accion === 'abrir_final'/);
    expect(detalle).toMatch(/Ir a la inspección final/);
    expect(detalle).toMatch(/avanceFinal\.reintentar\(\)/);
  });
});

// HU18 · restricción: el avance de la final solo se consulta y se pasa a la tarjeta con el servicio en camino de regreso.
describe('el avance de la final solo aplica en en_camino_regreso', () => {
  it('el hook no pide nada (aplica = false) fuera de en_camino_regreso', () => {
    const hook = leer('../../inspeccion/application/useAvanceInspeccionFinal.ts');
    expect(hook).toMatch(/const aplica = Boolean\(servicioId\) && estado === 'en_camino_regreso'/);
    expect(hook).toMatch(/if \(!aplica \|\| !servicioId\) return undefined;/);
  });

  it('el panel pasa avanceFinal a la tarjeta solo con el servicio en en_camino_regreso', () => {
    const panel = leer('./PanelConductor.tsx');
    expect(panel).toMatch(/servicioActivo\?\.estado === 'en_camino_regreso'\s*\?\s*\{ comprobacion: avanceFinal\.comprobacion, avance: avanceFinal\.avance \}\s*:\s*null/);
  });
});
