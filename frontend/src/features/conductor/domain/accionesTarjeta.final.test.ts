import { describe, expect, it } from 'vitest';
import { accionesDeTarjeta, TEXTO_CONTINUAR_INSPECCION_FINAL, TEXTO_INICIAR_INSPECCION_FINAL, TEXTO_REVISAR_Y_CERRAR_FINAL, TEXTO_VER_DETALLE } from './accionesTarjeta';

// HU18 · T28 · RH18-91, D3. La tarjeta del servicio en `en_camino_regreso` ofrece la inspección FINAL según su avance. Sin el argumento
// `avanceFinal` el comportamiento es EXACTAMENTE el de hoy (el spec de HU13 no se edita: accionesTarjeta.test.ts).
const AVANCE_INICIAL = { confirmados: 10, total: 10, cerrada: true };
const ok = (parcial: object) => ({ comprobacion: 'ok' as const, avance: { iniciada: true, cerrada: false, cubiertos: 0, total: 10, puedeCerrar: false, ...parcial } });

describe('accionesDeTarjeta · inspección final (en_camino_regreso)', () => {
  it('sin avanceFinal queda como siempre: solo «Ver detalle del servicio»', () => {
    const a = accionesDeTarjeta('en_camino_regreso', AVANCE_INICIAL);
    expect(a.principal).toMatchObject({ texto: TEXTO_VER_DETALLE, destino: 'detalle' });
    expect(a.secundaria).toBeNull();
    expect(a.sello).toBeNull();
  });

  it('final sin abrir → «Iniciar inspección final», hacia la inspección final, con «Ver detalle» como secundaria', () => {
    const a = accionesDeTarjeta('en_camino_regreso', null, null, ok({ iniciada: false }));
    expect(a.principal).toMatchObject({ texto: TEXTO_INICIAR_INSPECCION_FINAL, destino: 'inspeccion_final' });
    expect(a.secundaria).toMatchObject({ texto: TEXTO_VER_DETALLE, destino: 'detalle' });
    expect(a.sello).toBeNull();
  });

  it('final en curso → «Continuar inspección final (n/total)»; la etiqueta accesible empieza por el texto visible y lee «n de total»', () => {
    const a = accionesDeTarjeta('en_camino_regreso', null, null, ok({ cubiertos: 4 }));
    expect(a.principal?.texto).toBe(`${TEXTO_CONTINUAR_INSPECCION_FINAL} (4/10)`);
    expect(a.principal?.etiqueta).toBe(`${TEXTO_CONTINUAR_INSPECCION_FINAL}, 4 de 10 ángulos`);
    expect(a.principal?.etiqueta.startsWith(TEXTO_CONTINUAR_INSPECCION_FINAL)).toBe(true);
    expect(a.principal?.destino).toBe('inspeccion_final');
  });

  it('todo cubierto y sin cerrar → «Revisar y cerrar inspección final»', () => {
    const a = accionesDeTarjeta('en_camino_regreso', null, null, ok({ cubiertos: 10, puedeCerrar: true }));
    expect(a.principal).toMatchObject({ texto: TEXTO_REVISAR_Y_CERRAR_FINAL, destino: 'inspeccion_final' });
  });

  it('final cerrada → sello «Inspección final completa» y el principal abre el reporte comparativo (HU19)', () => {
    const a = accionesDeTarjeta('en_camino_regreso', null, null, ok({ cubiertos: 10, cerrada: true }));
    expect(a.sello).toBe('Inspección final completa');
    expect(a.principal).toMatchObject({ texto: 'Ver reporte comparativo', destino: 'reporte_comparativo', etiqueta: 'Ver reporte comparativo' });
    expect(a.secundaria).toMatchObject({ destino: 'detalle' });
  });

  it('no se pudo comprobar la final (error o en curso) → un botón neutro hacia la inspección final, sin cifras inventadas', () => {
    for (const comprobacion of ['error', 'cargando'] as const) {
      const a = accionesDeTarjeta('en_camino_regreso', null, null, { comprobacion, avance: null });
      expect(a.principal).toMatchObject({ texto: TEXTO_CONTINUAR_INSPECCION_FINAL, destino: 'inspeccion_final' });
      expect(a.principal?.texto).not.toMatch(/\(|NaN|undefined|null/);
      expect(a.sello).toBeNull();
    }
  });

  it('el argumento nuevo no cambia ningún otro estado', () => {
    for (const estado of ['conductor_asignado', 'en_camino_recogida', 'en_camino_lavadero', 'en_lavadero', 'lavado_terminado']) {
      expect(accionesDeTarjeta(estado, AVANCE_INICIAL, null, ok({ iniciada: false }))).toEqual(accionesDeTarjeta(estado, AVANCE_INICIAL));
    }
  });

  it('sin la palabra de otra HU en ningún texto de la final', () => {
    const a = accionesDeTarjeta('en_camino_regreso', null, null, ok({ cubiertos: 4 }));
    expect(JSON.stringify(a)).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado/i);
  });
});
