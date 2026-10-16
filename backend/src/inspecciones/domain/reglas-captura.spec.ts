import { ANGULOS_OBLIGATORIOS } from './plantilla-angulos.js';
import {
  autorizarAcceso,
  decidirConfirmar,
  decidirDescartar,
  esTransicionValida,
  estadoDeAvance,
  ESTADOS_TOMA,
  evaluarCierre,
  puedeCapturar,
  puedeSubirToma,
  tieneAdvertencias,
  type EstadoToma,
} from './reglas-captura.js';

// HU13 · T15 · RF-06, RF-07, RF-21…RF-26. Reglas PURAS (sin base ni red): quién y cuándo puede capturar, qué se puede hacer con
// una toma según su estado y cuándo se puede cerrar. Reflejan los triggers de la migración B (la base es la última palabra).
const OK = { permitido: true };
const NO = (codigo: string) => ({ permitido: false, codigo });
const SERVICIO = 'inspeccion_inicial';

describe('autorizarAcceso · rol × propiedad × operación', () => {
  const conductor = { rol: 'conductor' as const, userId: 'u-cond' };
  const propio = { conductorUserId: 'u-cond' };
  const ajeno = { conductorUserId: 'u-otro' };

  it.each([
    ['conductor asignado lee', conductor, propio, false, 'ok'],
    ['conductor asignado escribe', conductor, propio, true, 'ok'],
    ['otro conductor lee → 404', conductor, ajeno, false, 'NO_ENCONTRADO'],
    ['otro conductor escribe → 404', conductor, ajeno, true, 'NO_ENCONTRADO'],
    ['conductor y servicio inexistente → 404', conductor, null, false, 'NO_ENCONTRADO'],
    ['servicio sin conductor asignado → 404', conductor, { conductorUserId: null }, true, 'NO_ENCONTRADO'],
    ['admin lee cualquiera', { rol: 'admin' as const, userId: 'u-admin' }, ajeno, false, 'ok'],
    ['admin lee un servicio sin conductor', { rol: 'admin' as const, userId: 'u-admin' }, { conductorUserId: null }, false, 'ok'],
    ['admin escribe → prohibido (403)', { rol: 'admin' as const, userId: 'u-admin' }, ajeno, true, 'PROHIBIDO'],
    ['admin lee un servicio inexistente → 404', { rol: 'admin' as const, userId: 'u-admin' }, null, false, 'NO_ENCONTRADO'],
    ['cliente lee → prohibido (403)', { rol: 'cliente' as const, userId: 'u-cli' }, propio, false, 'PROHIBIDO'],
    ['cliente escribe → prohibido (403)', { rol: 'cliente' as const, userId: 'u-cli' }, propio, true, 'PROHIBIDO'],
  ])('%s', (_n, actor, servicio, escritura, esperado) => {
    expect(autorizarAcceso(actor, servicio, escritura)).toBe(esperado);
  });

  it('un rol desconocido nunca pasa (falla cerrado)', () => {
    expect(autorizarAcceso({ rol: 'sistema' as never, userId: 'x' }, propio, false)).toBe('PROHIBIDO');
    expect(autorizarAcceso({ rol: '' as never, userId: 'u-cond' }, propio, false)).toBe('PROHIBIDO');
  });

  it('el conductor se reconoce por el id del TOKEN, no por mayúsculas ni espacios', () => {
    expect(autorizarAcceso({ rol: 'conductor', userId: 'U-COND' }, propio, true)).toBe('NO_ENCONTRADO');
    expect(autorizarAcceso({ rol: 'conductor', userId: ' u-cond' }, propio, true)).toBe('NO_ENCONTRADO');
  });

  it('un id de conductor vacío no coincide con un servicio sin conductor', () => {
    expect(autorizarAcceso({ rol: 'conductor', userId: '' }, { conductorUserId: '' }, true)).toBe('NO_ENCONTRADO');
  });
});

describe('puedeCapturar · estado del servicio y de la inspección', () => {
  it('solo en inspeccion_inicial', () => {
    expect(puedeCapturar(SERVICIO, 'en_curso')).toEqual(OK);
  });

  it.each([
    'solicitado',
    'conductor_asignado',
    'en_camino_recogida',
    'en_camino_lavadero',
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
    'vehiculo_entregado',
    'servicio_finalizado',
    'cancelado',
    '',
    'INSPECCION_INICIAL',
  ])('el servicio en «%s» → ESTADO_SERVICIO_INVALIDO', (estado) => {
    expect(puedeCapturar(estado, 'en_curso')).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
  });

  it('inspección cerrada → INSPECCION_CERRADA', () => {
    expect(puedeCapturar(SERVICIO, 'cerrada')).toEqual(NO('INSPECCION_CERRADA'));
  });

  it('inspección todavía sin abrir (null) → permitido: se abre al vuelo', () => {
    expect(puedeCapturar(SERVICIO, null)).toEqual(OK);
  });

  it('el estado del servicio se revisa antes que el de la inspección', () => {
    expect(puedeCapturar('cancelado', 'cerrada')).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
  });
});

describe('puedeSubirToma · tope de intentos por ángulo (8)', () => {
  it.each([
    [0, true],
    [7, true], // la 8.ª toma todavía se admite
    [8, false], // la 9.ª no
    [9, false],
    [100, false],
  ])('con %i intentos usados → permitido: %s', (usados, permitido) => {
    expect(puedeSubirToma(SERVICIO, 'en_curso', usados)).toEqual(permitido ? OK : NO('DEMASIADOS_INTENTOS'));
  });

  it('respeta un máximo distinto', () => {
    expect(puedeSubirToma(SERVICIO, 'en_curso', 1, 2)).toEqual(OK);
    expect(puedeSubirToma(SERVICIO, 'en_curso', 2, 2)).toEqual(NO('DEMASIADOS_INTENTOS'));
  });

  it('primero el estado del servicio, luego la inspección cerrada, luego los intentos', () => {
    expect(puedeSubirToma('cancelado', 'cerrada', 99)).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
    expect(puedeSubirToma(SERVICIO, 'cerrada', 99)).toEqual(NO('INSPECCION_CERRADA'));
  });

  it('intentos negativos o no numéricos se rechazan (nunca se confunden con «cero»)', () => {
    expect(() => puedeSubirToma(SERVICIO, 'en_curso', -1)).toThrow();
    expect(() => puedeSubirToma(SERVICIO, 'en_curso', Number.NaN)).toThrow();
  });
});

describe('máquina de estados de una toma', () => {
  const permitidas: Array<[EstadoToma, EstadoToma]> = [
    ['subida', 'confirmada'],
    ['subida', 'descartada'],
    ['subida', 'reemplazada'],
    ['confirmada', 'reemplazada'],
  ];

  it('las únicas transiciones válidas son las 4 de la migración B', () => {
    for (const desde of ESTADOS_TOMA) {
      for (const hacia of ESTADOS_TOMA) {
        const esperado = permitidas.some(([d, h]) => d === desde && h === hacia);
        expect(esReal(desde, hacia), `${desde} → ${hacia}`).toBe(esperado);
      }
    }
    function esReal(d: EstadoToma, h: EstadoToma) {
      return esTransicionValida(d, h);
    }
  });

  it('descartada y reemplazada son terminales; confirmada no retrocede', () => {
    for (const h of ESTADOS_TOMA) {
      expect(esTransicionValida('descartada', h)).toBe(false);
      expect(esTransicionValida('reemplazada', h)).toBe(false);
    }
    expect(esTransicionValida('confirmada', 'subida')).toBe(false);
    expect(esTransicionValida('confirmada', 'descartada')).toBe(false);
  });

  it('un estado desconocido nunca transiciona', () => {
    expect(esTransicionValida('rara' as EstadoToma, 'confirmada')).toBe(false);
    expect(esTransicionValida('subida', 'rara' as EstadoToma)).toBe(false);
  });
});

describe('tieneAdvertencias', () => {
  it('es verdad si la toma no es aceptable o trae problemas', () => {
    expect(tieneAdvertencias({ aceptable: false, problemas: [] })).toBe(true);
    expect(tieneAdvertencias({ aceptable: true, problemas: [{}] })).toBe(true);
    expect(tieneAdvertencias({ aceptable: true, problemas: [] })).toBe(false);
  });
  it('aceptable desconocido (null) sin problemas no cuenta como advertencia', () => {
    expect(tieneAdvertencias({ aceptable: null, problemas: [] })).toBe(false);
  });
});

describe('decidirConfirmar', () => {
  const limpia = { estado: 'subida' as const, aceptable: true, problemas: [] };
  const conAviso = { estado: 'subida' as const, aceptable: false, problemas: [{}] };

  it('una toma aceptable se confirma sin aceptación explícita', () => {
    expect(decidirConfirmar(limpia, false, SERVICIO, 'en_curso')).toEqual(OK);
  });

  it('con advertencias exige la aceptación explícita', () => {
    expect(decidirConfirmar(conAviso, false, SERVICIO, 'en_curso')).toEqual(NO('REQUIERE_ACEPTAR_ADVERTENCIAS'));
    expect(decidirConfirmar(conAviso, true, SERVICIO, 'en_curso')).toEqual(OK);
  });

  it('confirmar lo ya confirmado es idempotente (200), incluso si la inspección ya se cerró', () => {
    const confirmada = { estado: 'confirmada' as const, aceptable: false, problemas: [{}] };
    expect(decidirConfirmar(confirmada, false, SERVICIO, 'en_curso')).toEqual({ permitido: true, idempotente: true });
    expect(decidirConfirmar(confirmada, false, SERVICIO, 'cerrada')).toEqual({ permitido: true, idempotente: true });
  });

  it.each(['reemplazada', 'descartada'] as const)('una toma %s → FOTO_NO_VIGENTE', (estado) => {
    expect(decidirConfirmar({ estado, aceptable: true, problemas: [] }, true, SERVICIO, 'en_curso')).toEqual(NO('FOTO_NO_VIGENTE'));
  });

  it('con la inspección cerrada o el servicio en otro estado no se confirma', () => {
    expect(decidirConfirmar(limpia, true, SERVICIO, 'cerrada')).toEqual(NO('INSPECCION_CERRADA'));
    expect(decidirConfirmar(limpia, true, 'en_camino_lavadero', 'en_curso')).toEqual(NO('ESTADO_SERVICIO_INVALIDO'));
  });
});

describe('decidirDescartar', () => {
  it('descarta una toma subida', () => {
    expect(decidirDescartar({ estado: 'subida' }, SERVICIO, 'en_curso')).toEqual(OK);
  });
  it('una toma confirmada no se descarta (FOTO_YA_CONFIRMADA); para cambiarla se repite la toma', () => {
    expect(decidirDescartar({ estado: 'confirmada' }, SERVICIO, 'en_curso')).toEqual(NO('FOTO_YA_CONFIRMADA'));
  });
  it.each(['reemplazada', 'descartada'] as const)('una toma %s → FOTO_NO_VIGENTE', (estado) => {
    expect(decidirDescartar({ estado }, SERVICIO, 'en_curso')).toEqual(NO('FOTO_NO_VIGENTE'));
  });
  it('con la inspección cerrada no se descarta', () => {
    expect(decidirDescartar({ estado: 'subida' }, SERVICIO, 'cerrada')).toEqual(NO('INSPECCION_CERRADA'));
  });
});

describe('evaluarCierre · obligatorios confirmados', () => {
  it('con todos los obligatorios confirmados se puede cerrar', () => {
    expect(evaluarCierre(ANGULOS_OBLIGATORIOS, [...ANGULOS_OBLIGATORIOS])).toEqual({ puedeCerrar: true, faltan: [] });
  });

  it('faltan los que no están, en el orden de la plantilla', () => {
    const confirmados = ANGULOS_OBLIGATORIOS.filter((a) => a !== 'trasera' && a !== 'tablero');
    expect(evaluarCierre(ANGULOS_OBLIGATORIOS, confirmados)).toEqual({ puedeCerrar: false, faltan: ['trasera', 'tablero'] });
  });

  it('nada confirmado → faltan todos', () => {
    const r = evaluarCierre(ANGULOS_OBLIGATORIOS, []);
    expect(r.puedeCerrar).toBe(false);
    expect(r.faltan).toEqual([...ANGULOS_OBLIGATORIOS]);
  });

  it('los opcionales y los ángulos desconocidos confirmados no cuentan ni estorban', () => {
    const r = evaluarCierre(ANGULOS_OBLIGATORIOS, [...ANGULOS_OBLIGATORIOS, 'baul', 'inventado']);
    expect(r.puedeCerrar).toBe(true);
  });

  it('un ángulo repetido en la lista no cambia el resultado', () => {
    const r = evaluarCierre(['frontal', 'trasera'], ['frontal', 'frontal']);
    expect(r).toEqual({ puedeCerrar: false, faltan: ['trasera'] });
  });

  it('sin obligatorios se puede cerrar (solo por completitud de la regla)', () => {
    expect(evaluarCierre([], [])).toEqual({ puedeCerrar: true, faltan: [] });
  });

  it('no modifica las listas de entrada', () => {
    const obligatorios = ['frontal', 'trasera'];
    const confirmados = ['frontal'];
    evaluarCierre(obligatorios, confirmados);
    expect(obligatorios).toEqual(['frontal', 'trasera']);
    expect(confirmados).toEqual(['frontal']);
  });
});

describe('estadoDeAvance · lo que ve el conductor en la lista de ángulos', () => {
  it('sin toma vigente → pendiente', () => {
    expect(estadoDeAvance(undefined)).toBe('pendiente');
  });
  it('subida → tomada', () => {
    expect(estadoDeAvance({ estado: 'subida', conAdvertencias: false })).toBe('tomada');
    expect(estadoDeAvance({ estado: 'subida', conAdvertencias: true })).toBe('tomada');
  });
  it('confirmada → confirmada; confirmada con advertencias → con_advertencia', () => {
    expect(estadoDeAvance({ estado: 'confirmada', conAdvertencias: false })).toBe('confirmada');
    expect(estadoDeAvance({ estado: 'confirmada', conAdvertencias: true })).toBe('con_advertencia');
  });
  it('una toma reemplazada o descartada no es la vigente → pendiente', () => {
    expect(estadoDeAvance({ estado: 'reemplazada', conAdvertencias: false })).toBe('pendiente');
    expect(estadoDeAvance({ estado: 'descartada', conAdvertencias: false })).toBe('pendiente');
  });
});
