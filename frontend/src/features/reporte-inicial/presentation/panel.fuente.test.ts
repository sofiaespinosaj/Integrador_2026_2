import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T36 · RH15-63, RH15-72, RH15-78. Contrato de fuente de la tarjeta y del banner de avisos del panel del conductor.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('T36: tarjeta y banner del panel del conductor', () => {
  const banner = sinComentarios(leer('./BannerAvisosReporte.tsx'));
  const tarjeta = sinComentarios(leer('../../conductor/presentation/ModuloServiciosAsignados.tsx'));
  const panel = sinComentarios(leer('../../conductor/presentation/PanelConductor.tsx'));
  const hookTarjeta = sinComentarios(leer('../application/useReporteTarjeta.ts'));
  const hookAvisos = sinComentarios(leer('../application/useAvisosReporte.ts'));

  it('el banner usa el tema, es un botón accesible de al menos 44 dp con etiqueta que EMPIEZA por el texto visible, y no pinta nada sin avisos', () => {
    expect(banner).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontSize\s*:|rgba?\(/);
    expect(banner).toContain("from '@/core/ui/tema'");
    expect(banner).toContain('accessibilityRole="button"');
    expect(banner).toContain('accessibilityLabel={`${texto} Toca para ver el reporte.`}');
    expect(banner).toMatch(/aviso:\s*\{[^}]*minHeight:\s*(44|48|56)/);
    expect(banner).toMatch(/if \(visibles\.length === 0\) return null/);
    expect(banner).toContain('textoAviso(aviso)');
  });

  it('los hooks solo LEEN (GET), con el foco del panel, y un fallo no inventa estado ni avisos', () => {
    expect(hookTarjeta).toContain('useFocusEffect');
    expect(hookTarjeta).toContain('.obtener(');
    expect(hookTarjeta).not.toMatch(/\.crear\(/);
    expect(hookTarjeta).toContain('setGuardado(null)');
    expect(hookAvisos).toContain('useFocusEffect');
    expect(hookAvisos).toContain('setAvisos([])');
    for (const c of [hookTarjeta, hookAvisos]) expect(c).not.toMatch(/Date\.now|new Date|console\./);
  });

  it('la tarjeta pasa el estado del reporte a accionesDeTarjeta y el botón del reporte llama a su propio destino', () => {
    expect(tarjeta).toContain('reporteTarjeta ?? null');
    expect(tarjeta).toContain("accion.destino === 'reporte'");
    expect(tarjeta).toContain('onPressReporte');
  });

  it('el panel consulta el reporte solo con la inspección cerrada, muestra el banner y abre el reporte', () => {
    expect(panel).toContain('useReporteTarjeta(');
    expect(panel).toContain('avanceInspeccion?.cerrada === true');
    expect(panel).toContain('<BannerAvisosReporte');
    expect(panel).toContain('/reporte-inicial/${encodeURIComponent(');
  });
});
