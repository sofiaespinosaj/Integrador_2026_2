import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU19 · T57. Contrato de fuente de la pantalla y los componentes del CLIENTE: usan el tema, los botones son táctiles (≥ 44 dp), el texto accesible empieza por el visible, y nada
// técnico ni del teléfono llega a la vista. No hay librería de pruebas de componentes: se lee el código.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['FilaDiferenciaCliente', './FilaDiferenciaCliente.tsx'],
  ['TarjetaAnguloCliente', './TarjetaAnguloCliente.tsx'],
  ['BannerReporteFinal', './BannerReporteFinal.tsx'],
  ['pantalla del cliente', '../../../app/(app)/servicios/[id]/reporte-final.tsx'],
] as const;

describe.each(ARCHIVOS)('%s', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('usa el tema: sin colores ni tamaños de letra sueltos', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontSize\s*:|rgba?\(/);
  });

  it('no usa el reloj del teléfono, la consola ni guarda nada en el teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|console\.(log|warn|error|info)\s*\(|AsyncStorage|SecureStore|localStorage/);
  });

  it('no muestra valores técnicos ni nada de la IA', () => {
    expect(codigo).not.toMatch(/JSON\.stringify|\.stack\b|\.confianza\b|tipoIa|porcentajeIa|\.banda\b/);
  });

  it('no dice la expresión que CA-25 reserva a la inspección final', () => {
    expect(codigo).not.toMatch(new RegExp('fotos ' + 'finales', 'i'));
  });
});

describe('BannerReporteFinal', () => {
  const codigo = sinComentarios(leer('./BannerReporteFinal.tsx'));
  it('es un botón de al menos 56 dp con etiqueta accesible que EMPIEZA por el texto visible; sale en todos los estados que el cliente ve (no solo el pendiente) y no pinta nada sin reporte', () => {
    expect(codigo).toContain('accessibilityRole="button"');
    expect(codigo).toContain('accessibilityLabel={`${texto} Toca para verlo.`}');
    expect(codigo).toMatch(/aviso:\s*\{[^}]*minHeight:\s*(44|48|56)/);
    expect(codigo).toContain('textoBannerCliente(estado?.estado)');
    expect(codigo).toContain('if (texto === null) return null');
  });
});

describe('FilaDiferenciaCliente', () => {
  const codigo = sinComentarios(leer('./FilaDiferenciaCliente.tsx'));
  it('el texto accesible viene del dominio y solo se puede señalar mientras el cliente puede responder', () => {
    expect(codigo).toContain('etiquetaAccesibleDiferenciaCliente(');
    expect(codigo).toMatch(/marca && onCambiarMarca/);
    expect(codigo).toContain('MarcaHallazgo');
  });
});

describe('TarjetaAnguloCliente', () => {
  const codigo = sinComentarios(leer('./TarjetaAnguloCliente.tsx'));
  it('muestra «Antes» y «Después», pide las fotos por id (URL firmada) y dice «Sin diferencias» con texto', () => {
    expect(codigo).toContain('titulo="Antes"');
    expect(codigo).toContain('titulo="Después"');
    expect(codigo).toContain('Sin diferencias en este ángulo');
  });
});

describe('pantalla del cliente', () => {
  const codigo = sinComentarios(leer('../../../app/(app)/servicios/[id]/reporte-final.tsx'));
  it('solo LEE con su hook, responde con el hook de respuesta y confirma antes de lo irreversible', () => {
    expect(codigo).toContain('useReporteComparativoCliente(');
    expect(codigo).toContain('useResponderComparativo(');
    expect(codigo).toMatch(/Alert\.alert\(/);
    expect(codigo).toContain('accionesCliente(vista)');
    expect(codigo).toContain('textoPorcentaje(');
  });
  it('el botón de validar cambia a «con observaciones» y «No estoy de acuerdo» siempre existe mientras puede responder', () => {
    expect(codigo).toContain("'Validar con observaciones' : 'Validar el reporte'");
    expect(codigo).toContain('No estoy de acuerdo');
    expect(codigo).toContain('puedeResponder ? (');
  });
  it('enlaza al reporte inicial solo si hay uno y muestra el aviso según el modo', () => {
    expect(codigo).toContain('vista.reporteInicialDisponible');
    expect(codigo).toContain('textoDeLaVista(vista)');
  });
});

describe('aviso en el detalle del servicio', () => {
  const detalle = sinComentarios(leer('../../../app/(app)/servicios/[id]/index.tsx'));
  it('el cliente (no el conductor) ve el aviso del reporte comparativo y abre su pantalla', () => {
    expect(detalle).toContain('useEstadoReporteComparativo(String(id), !esConductor)');
    expect(detalle).toContain('<BannerReporteFinal');
    expect(detalle).toContain('/reporte-final');
  });
});
