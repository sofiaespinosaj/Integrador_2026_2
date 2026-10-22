import { CONTEXTO_INSPECCION, esTipoInspeccion, TIPOS_INSPECCION } from './tipo-inspeccion.js';
import { ESTADO_SERVICIO_CAPTURA } from './reglas-captura.js';

// HU18 · T12 · D3, RH18-02, RH18-61. El tipo de inspección y el estado del servicio en el que se captura cada una. La INICIAL debe
// seguir exactamente como hoy (valor por defecto idéntico).
describe('CONTEXTO_INSPECCION', () => {
  it('hay dos tipos: inicial y final', () => {
    expect([...TIPOS_INSPECCION]).toEqual(['inicial', 'final']);
    expect(esTipoInspeccion('inicial')).toBe(true);
    expect(esTipoInspeccion('final')).toBe(true);
    for (const malo of ['', 'FINAL', 'intermedia', null, undefined, 1]) expect(esTipoInspeccion(malo)).toBe(false);
  });

  it('la inicial se captura en inspeccion_inicial, igual que la constante de HU13', () => {
    expect(CONTEXTO_INSPECCION.inicial).toEqual({ tipo: 'inicial', estadoServicioCaptura: 'inspeccion_inicial', revisaContenido: true });
    expect(CONTEXTO_INSPECCION.inicial.estadoServicioCaptura).toBe(ESTADO_SERVICIO_CAPTURA);
  });

  it('la final se captura en en_camino_regreso (D3), sin estado de servicio nuevo', () => {
    expect(CONTEXTO_INSPECCION.final).toEqual({ tipo: 'final', estadoServicioCaptura: 'en_camino_regreso', revisaContenido: false });
  });

  it('solo la inicial revisa el contenido con visión; la final no usa IA (CA-5)', () => {
    expect(CONTEXTO_INSPECCION.inicial.revisaContenido).toBe(true);
    expect(CONTEXTO_INSPECCION.final.revisaContenido).toBe(false);
  });

  it('es de solo lectura', () => {
    expect(Object.isFrozen(CONTEXTO_INSPECCION)).toBe(true);
    expect(Object.isFrozen(CONTEXTO_INSPECCION.final)).toBe(true);
  });
});
