import {
  ESTADOS_REPORTE,
  esBorrador,
  esTerminal,
  esTransicionValida,
  puedeVerElCliente,
  type EstadoReporte,
} from './estados.js';

// HU15 · T04 · RH15-33, RH15-40, RH15-41. Máquina de estados del reporte (PURA). Refleja el trigger hu15_reporte_antes_update
// de la migración B: la base es la última palabra, aquí se responde con un mensaje claro ANTES de llegar a ella.
const PERMITIDAS: ReadonlyArray<readonly [EstadoReporte, EstadoReporte]> = [
  ['generando', 'borrador_ia'],
  ['generando', 'borrador_manual'],
  ['borrador_ia', 'enviado_cliente'],
  ['borrador_manual', 'enviado_cliente'],
  ['enviado_cliente', 'aceptado'],
  ['enviado_cliente', 'con_discrepancia'],
  ['con_discrepancia', 'reemplazado'],
];

describe('estados del reporte', () => {
  it('son exactamente siete, en el orden del flujo', () => {
    expect([...ESTADOS_REPORTE]).toEqual([
      'generando',
      'borrador_ia',
      'borrador_manual',
      'enviado_cliente',
      'aceptado',
      'con_discrepancia',
      'reemplazado',
    ]);
  });
});

describe('esTransicionValida', () => {
  it.each(PERMITIDAS)('permite %s → %s', (de, a) => {
    expect(esTransicionValida(de, a)).toBe(true);
  });

  it('rechaza TODAS las demás combinaciones (49 − 7 permitidas, incluidas las de un estado a sí mismo)', () => {
    const permitidas = new Set(PERMITIDAS.map(([de, a]) => `${de}>${a}`));
    let rechazadas = 0;
    for (const de of ESTADOS_REPORTE) {
      for (const a of ESTADOS_REPORTE) {
        if (permitidas.has(`${de}>${a}`)) continue;
        expect(esTransicionValida(de, a), `${de} → ${a}`).toBe(false);
        rechazadas += 1;
      }
    }
    expect(rechazadas).toBe(42);
  });

  it('un estado desconocido nunca es válido (ni como origen ni como destino)', () => {
    expect(esTransicionValida('toString' as EstadoReporte, 'aceptado')).toBe(false);
    expect(esTransicionValida('generando', '__proto__' as EstadoReporte)).toBe(false);
  });
});

describe('esTerminal (RH15-40)', () => {
  it('solo aceptado y reemplazado son terminales', () => {
    const terminales = ESTADOS_REPORTE.filter(esTerminal);
    expect(terminales).toEqual(['aceptado', 'reemplazado']);
  });

  it('desde un terminal no sale ninguna transición', () => {
    for (const terminal of ['aceptado', 'reemplazado'] as const) {
      for (const a of ESTADOS_REPORTE) expect(esTransicionValida(terminal, a)).toBe(false);
    }
  });
});

describe('esBorrador', () => {
  it('solo borrador_ia y borrador_manual admiten la auditoría del conductor', () => {
    expect(ESTADOS_REPORTE.filter(esBorrador)).toEqual(['borrador_ia', 'borrador_manual']);
  });
});

describe('puedeVerElCliente (RH15-27)', () => {
  it('nunca ve un reporte generándose ni en borrador ni reemplazado', () => {
    expect(ESTADOS_REPORTE.filter(puedeVerElCliente)).toEqual(['enviado_cliente', 'aceptado', 'con_discrepancia']);
  });
});
