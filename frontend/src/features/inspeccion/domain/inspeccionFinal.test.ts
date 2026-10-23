import { describe, expect, it } from 'vitest';
import { MENSAJES_POR_CODIGO } from './errores';
import {
  avanceFinalDeVista,
  conteoExigidos,
  estadoBotonEntrega,
  MOTIVO_NO_SE_PUDO_COMPROBAR,
  MOTIVO_PRIMERO_CERRAR,
  puedeRegistrarExcepcion,
  resumenFinal,
  textoContadorExcepciones,
  textoExcepcionesCerrada,
  textoMotivo,
} from './inspeccionFinal';
import type { AnguloVistaFinal, VistaInspeccionFinal } from './tiposFinal';

// HU18 · T28 · RH18-31, RH18-40, RH18-56, RH18-91, CA-22. Dominio puro de la inspección FINAL en la app: qué se exige, qué falta, cuándo se
// puede registrar una excepción y, sobre todo, cuándo el botón de entrega está habilitado (FALLA CERRADO: solo con la final comprobada y
// cerrada). Todo en español y sin «NaN», «undefined» ni «null» en pantalla.
const MOTIVOS = [
  { codigo: 'espacio_insuficiente', texto: 'No hay espacio para ubicarme frente a este ángulo' },
  { codigo: 'falla_del_dispositivo', texto: 'Falla técnica del teléfono o de la cámara' },
];

function angulo(id: string, extra: Partial<AnguloVistaFinal> = {}): AnguloVistaFinal {
  return {
    id, etiqueta: id, instruccion: 'x', obligatorio: true, orientacion: 'apaisada', silueta: 'frente', orden: 1,
    estado: 'pendiente', fotoId: null, intento: null, aceptable: null, problemas: [], conAdvertencias: false,
    exigido: true, tieneFotoInicial: true, excepcion: null, ...extra,
  };
}
function vista(angulos: AnguloVistaFinal[], extra: Partial<VistaInspeccionFinal> = {}): VistaInspeccionFinal {
  return {
    servicioId: 's1', iniciada: true, cerrada: false, version: 1, angulos, puedeCerrar: false, faltan: [],
    excepcionesActivas: 0, maxExcepciones: 3, motivos: MOTIVOS, ...extra,
  };
}

describe('conteoExigidos y resumenFinal', () => {
  it('cuenta fotos y excepciones sobre los ángulos EXIGIDOS; los no exigidos no cuentan', () => {
    const v = vista([
      angulo('a', { estado: 'confirmada' }),
      angulo('b', { estado: 'con_advertencia' }),
      angulo('c', { excepcion: { id: 'e1', motivo: 'espacio_insuficiente' } }),
      angulo('d'),
      angulo('e', { exigido: false, obligatorio: false, estado: 'confirmada' }),
    ]);
    expect(conteoExigidos(v)).toEqual({ total: 4, fotos: 2, excepciones: 1, cubiertos: 3 });
    expect(resumenFinal(v)).toBe('3 de 4 ángulos listos');
  });

  it('cerrada, completa o vacía: textos propios y sin cifras raras', () => {
    expect(resumenFinal(vista([angulo('a')], { cerrada: true }))).toBe('Inspección final cerrada');
    expect(resumenFinal(vista([angulo('a', { estado: 'confirmada' })]))).toBe('Todos los ángulos están listos para cerrar');
    expect(resumenFinal(null)).toBe('Aún no hay fotos finales');
    expect(resumenFinal(vista([]))).toBe('Aún no hay fotos finales');
    for (const t of [resumenFinal(vista([angulo('a')])), resumenFinal(undefined)]) expect(t).not.toMatch(/NaN|undefined|null/);
  });
});

describe('textoContadorExcepciones y textoMotivo', () => {
  it('«Excepciones: n de máx», sin NaN aunque falten datos', () => {
    expect(textoContadorExcepciones(vista([], { excepcionesActivas: 1, maxExcepciones: 3 }))).toBe('Excepciones: 1 de 3');
    expect(textoContadorExcepciones(vista([], { excepcionesActivas: Number.NaN, maxExcepciones: Number.NaN }))).toBe('Excepciones: 0');
    expect(textoContadorExcepciones(null)).toBe('Excepciones: 0');
  });

  it('el texto del motivo sale del catálogo del servidor; un código desconocido cae en un texto neutro', () => {
    expect(textoMotivo(MOTIVOS, 'falla_del_dispositivo')).toBe('Falla técnica del teléfono o de la cámara');
    expect(textoMotivo(MOTIVOS, 'raro')).toBe('Motivo registrado');
    expect(textoMotivo(MOTIVOS, 'toString')).toBe('Motivo registrado');
    expect(textoMotivo(undefined as never, 'x')).toBe('Motivo registrado');
  });
});

describe('puedeRegistrarExcepcion (D5, D15)', () => {
  it('un ángulo exigido y sin foto confirmada, con cupo, la admite', () => {
    expect(puedeRegistrarExcepcion(vista([angulo('a')]), angulo('a'))).toEqual({ permitido: true, motivo: null });
  });

  it('no la admite: no exigido, ya con foto confirmada, ya con excepción, con la inspección cerrada', () => {
    const v = vista([angulo('a')]);
    expect(puedeRegistrarExcepcion(v, angulo('x', { exigido: false })).permitido).toBe(false);
    expect(puedeRegistrarExcepcion(v, angulo('a', { estado: 'confirmada' })).permitido).toBe(false);
    expect(puedeRegistrarExcepcion(v, angulo('a', { estado: 'con_advertencia' })).permitido).toBe(false);
    expect(puedeRegistrarExcepcion(v, angulo('a', { excepcion: { id: 'e', motivo: 'espacio_insuficiente' } })).permitido).toBe(false);
    expect(puedeRegistrarExcepcion(vista([angulo('a')], { cerrada: true }), angulo('a')).permitido).toBe(false);
  });

  it('con el tope lleno la deshabilita y lo explica con el máximo (D15)', () => {
    const r = puedeRegistrarExcepcion(vista([angulo('a')], { excepcionesActivas: 3, maxExcepciones: 3 }), angulo('a'));
    expect(r.permitido).toBe(false);
    expect(r.motivo).toBe('Llegaste al máximo de 3 excepciones. Toma las fotos que faltan o avisa a administración.');
  });

  it('un tope ilegible no bloquea ni inventa cifras', () => {
    const r = puedeRegistrarExcepcion(vista([angulo('a')], { excepcionesActivas: 0, maxExcepciones: Number.NaN }), angulo('a'));
    expect(r.permitido).toBe(true);
  });
});

describe('avanceFinalDeVista', () => {
  it('resume la vista; sin vista o sin ángulos no hay avance', () => {
    const v = vista([angulo('a', { estado: 'confirmada' }), angulo('b')], { puedeCerrar: false });
    expect(avanceFinalDeVista(v)).toEqual({ iniciada: true, cerrada: false, cubiertos: 1, total: 2, puedeCerrar: false });
    expect(avanceFinalDeVista(vista([angulo('a', { estado: 'confirmada' })], { cerrada: true }))).toMatchObject({ cerrada: true });
    expect(avanceFinalDeVista(null)).toBeNull();
    expect(avanceFinalDeVista(vista([]))).toBeNull();
    expect(avanceFinalDeVista({ ...vista([]), angulos: undefined } as never)).toBeNull();
  });

  it('cerrada solo es true si la vista lo dice exactamente (nada de truthy)', () => {
    expect(avanceFinalDeVista({ ...vista([angulo('a')]), cerrada: 'si' as never })?.cerrada).toBe(false);
  });
});

describe('estadoBotonEntrega · FALLA CERRADO (RH18-56, CA-22)', () => {
  const cerrada = { iniciada: true, cerrada: true, cubiertos: 10, total: 10, puedeCerrar: false };
  const abierta = { iniciada: true, cerrada: false, cubiertos: 4, total: 10, puedeCerrar: false };

  it('SOLO con la final comprobada y cerrada queda habilitado', () => {
    expect(estadoBotonEntrega('ok', cerrada)).toEqual({ habilitado: true, motivo: null, accion: 'ninguna' });
  });

  it('final comprobada pero sin cerrar: deshabilitado, con el motivo y un acceso a la inspección final', () => {
    expect(estadoBotonEntrega('ok', abierta)).toEqual({ habilitado: false, motivo: MOTIVO_PRIMERO_CERRAR, accion: 'abrir_final' });
    expect(MOTIVO_PRIMERO_CERRAR).toBe('Primero cierra la inspección final');
  });

  it('error al comprobar: deshabilitado con «No se pudo comprobar la inspección final» y la acción de reintentar', () => {
    expect(estadoBotonEntrega('error', null)).toEqual({ habilitado: false, motivo: MOTIVO_NO_SE_PUDO_COMPROBAR, accion: 'reintentar' });
    expect(MOTIVO_NO_SE_PUDO_COMPROBAR).toBe('No se pudo comprobar la inspección final');
  });

  it('un error NUNCA habilita, aunque quede un avance viejo «cerrado» (no se queda con un dato anterior)', () => {
    expect(estadoBotonEntrega('error', cerrada).habilitado).toBe(false);
  });

  it('comprobación en curso: deshabilitado, sin acción', () => {
    expect(estadoBotonEntrega('cargando', null)).toEqual({ habilitado: false, motivo: 'Comprobando la inspección final…', accion: 'ninguna' });
    expect(estadoBotonEntrega('cargando', cerrada).habilitado).toBe(false);
  });

  it('«ok» sin avance (la lectura no trajo ángulos) o con cerrada ≠ true: no habilita', () => {
    expect(estadoBotonEntrega('ok', null).habilitado).toBe(false);
    expect(estadoBotonEntrega('ok', { ...cerrada, cerrada: 'true' as never }).habilitado).toBe(false);
  });

  it('un valor de comprobación desconocido tampoco habilita', () => {
    expect(estadoBotonEntrega('raro' as never, cerrada).habilitado).toBe(false);
  });
});

describe('mensajes de error de la inspección final (contrato con el backend)', () => {
  it.each(['ESTADO_SERVICIO_INVALIDO_FINAL', 'MOTIVO_NO_VALIDO', 'EXCEPCION_NO_PERMITIDA', 'EXCEPCION_YA_REGISTRADA', 'TOPE_EXCEPCIONES', 'FALTAN_ANGULOS'])(
    '%s tiene mensaje en español',
    (codigo) => {
      expect(MENSAJES_POR_CODIGO[codigo]).toBeTruthy();
      expect(MENSAJES_POR_CODIGO[codigo]).not.toMatch(/undefined|null|NaN/);
    },
  );

  it('el mensaje del estado de la final no habla de la inspección inicial ni usa las palabras de otra HU', () => {
    expect(MENSAJES_POR_CODIGO.ESTADO_SERVICIO_INVALIDO_FINAL).not.toMatch(/inicial/i);
    for (const c of ['ESTADO_SERVICIO_INVALIDO_FINAL', 'EXCEPCION_NO_PERMITIDA', 'TOPE_EXCEPCIONES', 'FALTAN_ANGULOS']) {
      expect(MENSAJES_POR_CODIGO[c]).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado/i);
    }
  });
});

// HU18 · en la inspección ya CERRADA el contador «0 de 3» confunde (parece que faltan excepciones): sin excepciones dice «Sin excepciones»; con
// excepciones conserva «Excepciones: n de máx».
describe('textoExcepcionesCerrada', () => {
  it('sin excepciones: «Sin excepciones» (también con datos ilegibles, nunca «0 de 3», NaN ni undefined)', () => {
    expect(textoExcepcionesCerrada(vista([], { excepcionesActivas: 0, maxExcepciones: 3 }))).toBe('Sin excepciones');
    expect(textoExcepcionesCerrada(vista([], { excepcionesActivas: Number.NaN, maxExcepciones: 3 }))).toBe('Sin excepciones');
    expect(textoExcepcionesCerrada(null)).toBe('Sin excepciones');
    expect(textoExcepcionesCerrada(undefined)).toBe('Sin excepciones');
  });

  it('con excepciones conserva «Excepciones: n de máx»', () => {
    expect(textoExcepcionesCerrada(vista([], { excepcionesActivas: 2, maxExcepciones: 3 }))).toBe('Excepciones: 2 de 3');
    expect(textoExcepcionesCerrada(vista([], { excepcionesActivas: 1, maxExcepciones: 3 }))).toBe('Excepciones: 1 de 3');
  });
});
