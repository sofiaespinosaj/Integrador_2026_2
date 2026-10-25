import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU19 · T58 · RH19-50, CA 36. Contrato de fuente del botón de entrega del conductor y de su hook: la regla de la inspección final (HU18) no se toca; el reporte comparativo se AGREGA,
// falla cerrado, solo lee, y se repite al recuperar el foco. No hay librería de pruebas de componentes: se lee el código.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('useComprobacionReporteComparativo', () => {
  const codigo = sinComentarios(leer('../application/useComprobacionReporteComparativo.ts'));
  it('solo LEE el estado, con el foco, y solo aplica con el servicio en camino de regreso', () => {
    expect(codigo).toContain('useFocusEffect');
    expect(codigo).toMatch(/comparativoApi\s*\.estado\(/);
    expect(codigo).not.toMatch(/comparativoApi\.(crear|auditar|agregar|confirmar|responder)\b/);
    expect(codigo).toContain('const aplica = Boolean(servicioId) && aplicaAlEstado');
    expect(codigo).toContain('if (!aplica || !servicioId) return undefined');
  });
  it('FALLA CERRADO: un error es «error» y nunca conserva un estado anterior', () => {
    expect(codigo).toContain("comprobacion: 'error', estado: null");
    expect(codigo).toContain('setGuardado(null)');
    expect(codigo).toContain("comprobacion: vigente ? vigente.comprobacion : 'cargando'");
  });
  it('no usa el reloj del teléfono ni la consola', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|console\.(log|warn|error|info)\s*\(/);
  });
});

describe('botón «Confirmar Entrega del Vehículo» en el detalle del conductor', () => {
  const detalle = sinComentarios(leer('../../conductor/presentation/PantallaDetalleServicioConductor.tsx'));
  it('conserva la regla de la inspección final y le AGREGA el reporte comparativo', () => {
    expect(detalle).toContain('estadoBotonEntrega(avanceFinal.comprobacion, avanceFinal.avance)');
    expect(detalle).toContain("useComprobacionReporteComparativo(servicio.id, servicio.estado === 'en_camino_regreso')");
    expect(detalle).toContain('estadoEntregaConReporte(entregaDeLaFinal, reporteComparativo.comprobacion, reporteComparativo.estado)');
  });
  it('«Reintentar» vuelve a comprobar las dos cosas y hay acceso al reporte comparativo', () => {
    expect(detalle).toContain('avanceFinal.reintentar()');
    expect(detalle).toContain('reporteComparativo.reintentar()');
    expect(detalle).toContain("entrega.accion === 'abrir_reporte'");
    expect(detalle).toContain('Ir al reporte comparativo');
    expect(detalle).toContain('/reporte-comparativo/${encodeURIComponent(servicio.id)}');
  });
  it('el botón sigue deshabilitado y sin avanzar si la entrega no está habilitada', () => {
    expect(detalle).toContain('disabled={cargando || entregaBloqueada}');
    expect(detalle).toContain('if (entregaBloqueada) return;');
  });
});

describe('la bandeja de notificaciones', () => {
  const dominio = sinComentarios(leer('../../reporte-inicial/domain/notificaciones.ts'));
  it('acepta los cuatro tipos nuevos y solo las pantallas del reporte', () => {
    for (const t of ['comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto']) expect(dominio).toContain(`'${t}'`);
    expect(dominio).toContain('reporte-final');
    expect(dominio).toContain('reporte-comparativo');
  });
});
