import { describe, expect, it } from 'vitest';
import {
  etiquetaEstado,
  etiquetaTipoDano,
  resumenTexto,
  avisosVisibles,
  textoAviso,
  textoBanda,
  textoModoManual,
  textoRespuestaDelCliente,
  ubicacionAproximada,
} from './textos';
import { ESTADOS_REPORTE } from './tipos';

// HU15 · T32 · RH15-63, RH15-65, RH15-68. Los textos que ve la persona salen del dominio (puro, en español) y NUNCA muestran «NaN», «undefined»
// ni «null», aunque el servidor mande un dato raro.
const FEO = /NaN|undefined|null|\[object/;

describe('textoBanda: «Confianza baja/media/alta» (nunca un número)', () => {
  it.each([
    ['baja', 'Confianza baja'],
    ['media', 'Confianza media'],
    ['alta', 'Confianza alta'],
  ])('%s → %s', (banda, texto) => {
    expect(textoBanda(banda)).toBe(texto);
  });

  it.each([undefined, null, '', 'altísima', 0.9, {}, 'toString', '__proto__'])('una banda desconocida (%j) no tiene texto', (banda) => {
    expect(textoBanda(banda)).toBeNull();
  });
});

describe('etiquetaEstado: una por cada estado del reporte, vista del conductor', () => {
  const ESPERADAS: Record<string, string> = {
    generando: 'Generando reporte…',
    borrador_ia: 'Borrador por revisar',
    borrador_manual: 'Borrador por elaborar',
    enviado_cliente: 'Enviado al cliente',
    aceptado: 'Aceptado por el cliente',
    con_discrepancia: 'El cliente no estuvo de acuerdo',
    reemplazado: 'Versión anterior',
  };

  it('cubre todos los estados del backend', () => {
    expect(Object.keys(ESPERADAS).sort()).toEqual([...ESTADOS_REPORTE].sort());
  });

  it.each(Object.entries(ESPERADAS))('%s → «%s»', (estado, texto) => {
    expect(etiquetaEstado(estado)).toBe(texto);
    expect(etiquetaEstado(estado)).not.toMatch(FEO);
  });

  it('«sin respuesta» (24 h sin que el cliente conteste) cambia el texto de «enviado»', () => {
    expect(etiquetaEstado('enviado_cliente', { sinRespuesta: true })).toBe('El cliente no ha respondido');
    expect(etiquetaEstado('aceptado', { sinRespuesta: true })).toBe('Aceptado por el cliente');
  });

  it.each([undefined, null, '', 'otro', 7, 'constructor'])('un estado raro (%j) no rompe ni muestra basura', (estado) => {
    const texto = etiquetaEstado(estado);
    expect(texto).toBe('Estado desconocido');
    expect(texto).not.toMatch(FEO);
  });
});

describe('textoModoManual: por qué el reporte se elabora a mano', () => {
  it.each([
    ['ia_apagada', 'Este reporte se elabora a mano.'],
    ['fallo_proveedor', 'No pudimos generar el reporte automático. Elabóralo a mano.'],
    ['tiempo_agotado', 'No pudimos generar el reporte automático. Elabóralo a mano.'],
    ['salida_invalida', 'No pudimos generar el reporte automático. Elabóralo a mano.'],
    ['tope_excedido', 'No pudimos generar el reporte automático. Elabóralo a mano.'],
    ['ajuste_discrepancia', 'Versión nueva: revisa lo que el cliente marcó y ajusta el reporte.'],
  ])('%s → %s', (motivo, texto) => {
    expect(textoModoManual(motivo)).toBe(texto);
  });

  it.each([undefined, null, '', 'raro', 3])('sin motivo conocido (%j) no hay texto', (motivo) => {
    expect(textoModoManual(motivo)).toBeNull();
  });
});

describe('etiquetaTipoDano', () => {
  it('usa la etiqueta que manda el servidor y, si falta o es rara, «Otro daño»', () => {
    expect(etiquetaTipoDano('Rayón')).toBe('Rayón');
    for (const raro of [undefined, null, '', '   ', 5, 'null', 'undefined']) expect(etiquetaTipoDano(raro)).toBe('Otro daño');
  });
});

describe('ubicacionAproximada: alternativa en texto de la zona (RH15-68)', () => {
  const z = (x: number, y: number, ancho = 0.1, alto = 0.1) => ({ x, y, ancho, alto });

  it.each([
    [z(0.05, 0.05), 'arriba a la izquierda'],
    [z(0.45, 0.05), 'arriba al centro'],
    [z(0.85, 0.05), 'arriba a la derecha'],
    [z(0.05, 0.45), 'a la izquierda'],
    [z(0.45, 0.45), 'al centro'],
    [z(0.85, 0.45), 'a la derecha'],
    [z(0.05, 0.85), 'abajo a la izquierda'],
    [z(0.45, 0.85), 'abajo al centro'],
    [z(0.85, 0.85), 'abajo a la derecha'],
  ])('según dónde cae el centro de la zona → «%s»', (zona, texto) => {
    expect(ubicacionAproximada(zona)).toBe(texto);
  });

  it('usa el CENTRO de la zona, no su esquina', () => {
    expect(ubicacionAproximada(z(0, 0, 1, 1))).toBe('al centro');
    expect(ubicacionAproximada(z(0.6, 0.6, 0.4, 0.4))).toBe('abajo a la derecha');
  });

  it.each([undefined, null, {}, { x: 0.1 }, z(Number.NaN, 0.1), z(0.1, Number.POSITIVE_INFINITY), z(-1, 0.1), z(0.1, 0.1, 0, 0.1), z(0.9, 0.1, 0.5, 0.1)])(
    'una zona ausente o inválida (%j) no tiene ubicación',
    (zona) => {
      expect(ubicacionAproximada(zona)).toBeNull();
    },
  );
});

describe('resumenTexto', () => {
  it('cuenta con singular y plural, solo lo que hay', () => {
    expect(resumenTexto({ confirmados: 2, descartados: 1, agregados: 1, propuestos: 3, bajaConfianza: 0 })).toBe(
      '2 confirmados · 1 descartado · 1 agregado a mano · 3 por revisar',
    );
    expect(resumenTexto({ confirmados: 1, descartados: 0, agregados: 0, propuestos: 1, bajaConfianza: 0 })).toBe('1 confirmado · 1 por revisar');
  });

  it('sin hallazgos: «Sin daños registrados»', () => {
    expect(resumenTexto({ confirmados: 0, descartados: 0, agregados: 0, propuestos: 0, bajaConfianza: 0 })).toBe('Sin daños registrados');
  });

  it('avisa cuántos son de confianza baja', () => {
    expect(resumenTexto({ confirmados: 0, descartados: 0, agregados: 0, propuestos: 2, bajaConfianza: 1 })).toBe('2 por revisar · 1 de confianza baja');
    expect(resumenTexto({ confirmados: 0, descartados: 0, agregados: 0, propuestos: 3, bajaConfianza: 3 })).toBe('3 por revisar · 3 de confianza baja');
  });

  it.each([undefined, null, {}, { confirmados: Number.NaN }, { confirmados: -2, propuestos: 'x' }])('datos raros (%j) → «Sin daños registrados», nunca NaN', (r) => {
    const texto = resumenTexto(r as never);
    expect(texto).toBe('Sin daños registrados');
    expect(texto).not.toMatch(FEO);
  });
});

describe('textoRespuestaDelCliente: lo que el conductor lee de la respuesta (RH15-78)', () => {
  it('aceptó sin correcciones, con correcciones, o no estuvo de acuerdo', () => {
    expect(textoRespuestaDelCliente({ aceptado: true, conCorrecciones: false })).toBe('El cliente aceptó el reporte.');
    expect(textoRespuestaDelCliente({ aceptado: true, conCorrecciones: true })).toBe('El cliente aceptó el reporte con correcciones.');
    expect(textoRespuestaDelCliente({ aceptado: false, conCorrecciones: false })).toBe('El cliente no estuvo de acuerdo con el reporte.');
  });

  it('sin respuesta (o datos raros) no hay texto', () => {
    for (const r of [undefined, null, {}, { aceptado: 'si' }]) expect(textoRespuestaDelCliente(r as never)).toBeNull();
  });
});

describe('textoAviso: el banner del panel del conductor (RH15-78)', () => {
  const aviso = (cambios: Record<string, unknown> = {}) => ({ estado: 'aceptado', conCorrecciones: false, escalado: false, ...cambios });

  it('aceptó, aceptó con correcciones o no estuvo de acuerdo', () => {
    expect(textoAviso(aviso())).toBe('El cliente aceptó el reporte.');
    expect(textoAviso(aviso({ conCorrecciones: true }))).toBe('El cliente aceptó el reporte con correcciones.');
    expect(textoAviso(aviso({ estado: 'con_discrepancia' }))).toBe('El cliente no estuvo de acuerdo con el reporte.');
  });

  it('si el reporte escaló a administración, lo dice', () => {
    expect(textoAviso(aviso({ estado: 'con_discrepancia', escalado: true }))).toBe('El cliente no estuvo de acuerdo con el reporte. Administración ya está al tanto de este reporte.');
  });

  it('un aviso raro no tiene texto', () => {
    for (const raro of [null, undefined, {}, { estado: 'enviado_cliente' }, { estado: 3 }]) expect(textoAviso(raro as never)).toBeNull();
  });
});

describe('avisosVisibles: cuántos avisos se muestran de una vez', () => {
  const avisos = (n: number) =>
    Array.from({ length: n }, (_v, i) => ({ servicioId: `s${i}`, reporteId: `r${i}`, version: 1, estado: 'aceptado' as const, conCorrecciones: false, respondidoAt: '2026-10-16T10:00:00.000Z', escalado: false }));

  it('muestra hasta 3 y cuenta el resto', () => {
    expect(avisosVisibles(avisos(0))).toEqual({ visibles: [], restantes: 0 });
    expect(avisosVisibles(avisos(2)).visibles).toHaveLength(2);
    const muchos = avisosVisibles(avisos(5));
    expect(muchos.visibles.map((a) => a.servicioId)).toEqual(['s0', 's1', 's2']);
    expect(muchos.restantes).toBe(2);
  });

  it('algo que no es lista da vacío', () => {
    expect(avisosVisibles(null as never)).toEqual({ visibles: [], restantes: 0 });
  });
});
