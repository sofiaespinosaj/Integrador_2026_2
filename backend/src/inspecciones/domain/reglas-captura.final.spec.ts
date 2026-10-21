import { CONTEXTO_INSPECCION } from './tipo-inspeccion.js';
import { decidirConfirmar, decidirDescartar, puedeCapturar, puedeSubirToma } from './reglas-captura.js';

// HU18 · T13 · RH18-02, RH18-61. Las reglas de captura admiten un estado de servicio requerido (por defecto el de la inicial, sin cambios).
const FINAL = CONTEXTO_INSPECCION.final.estadoServicioCaptura;
const INICIAL = CONTEXTO_INSPECCION.inicial.estadoServicioCaptura;
const NO = (codigo: string) => ({ permitido: false, codigo });

describe('reglas de captura con estado requerido', () => {
  it('puedeCapturar: la final solo en en_camino_regreso; la inicial sigue igual por defecto', () => {
    expect(puedeCapturar('en_camino_regreso', null, FINAL)).toEqual({ permitido: true });
    expect(puedeCapturar('inspeccion_inicial', null, FINAL)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(puedeCapturar('lavado_terminado', 'en_curso', FINAL)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(puedeCapturar('en_camino_regreso', 'cerrada', FINAL)).toEqual(NO('INSPECCION_CERRADA'));
    // por defecto (inicial)
    expect(puedeCapturar('inspeccion_inicial', null)).toEqual({ permitido: true });
    expect(puedeCapturar('en_camino_regreso', null)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(puedeCapturar('inspeccion_inicial', null, INICIAL)).toEqual({ permitido: true });
  });

  it('puedeSubirToma: respeta el estado requerido y el tope de intentos', () => {
    expect(puedeSubirToma('en_camino_regreso', 'en_curso', 0, 8, FINAL)).toEqual({ permitido: true });
    expect(puedeSubirToma('inspeccion_inicial', 'en_curso', 0, 8, FINAL)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(puedeSubirToma('en_camino_regreso', 'en_curso', 8, 8, FINAL)).toEqual(NO('DEMASIADOS_INTENTOS'));
    expect(puedeSubirToma('inspeccion_inicial', 'en_curso', 0)).toEqual({ permitido: true });
    expect(puedeSubirToma('en_camino_regreso', 'en_curso', 0)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
  });

  it('decidirConfirmar y decidirDescartar: lo mismo', () => {
    const foto = { estado: 'subida' as const, aceptable: true, problemas: [] };
    expect(decidirConfirmar(foto, false, 'en_camino_regreso', 'en_curso', FINAL)).toEqual({ permitido: true });
    expect(decidirConfirmar(foto, false, 'inspeccion_inicial', 'en_curso', FINAL)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(decidirConfirmar(foto, false, 'inspeccion_inicial', 'en_curso')).toEqual({ permitido: true });
    expect(decidirConfirmar(foto, false, 'en_camino_regreso', 'en_curso')).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(decidirDescartar({ estado: 'subida' }, 'en_camino_regreso', 'en_curso', FINAL)).toEqual({ permitido: true });
    expect(decidirDescartar({ estado: 'subida' }, 'inspeccion_inicial', 'en_curso', FINAL)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(decidirDescartar({ estado: 'subida' }, 'inspeccion_inicial', 'en_curso')).toEqual({ permitido: true });
  });
});
