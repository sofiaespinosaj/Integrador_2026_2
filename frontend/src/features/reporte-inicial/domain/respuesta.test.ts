import { describe, expect, it } from 'vitest';
import {
  LIMITE_COMENTARIO_GENERAL,
  MAXIMO_AGREGADOS,
  PASOS_REVISION_CLIENTE,
  TEXTO_ACEPTADO_POR_CLIENTE,
  resumenParaCliente,
  construirEntradaRespuesta,
  textoEstadoParaCliente,
  validarRespuestaCliente,
  type BorradorRespuesta,
} from './respuesta';

describe('textos amables para el cliente', () => {
  it('tres pasos cortos para revisar el reporte (mirar, marcar, responder)', () => {
    expect([...PASOS_REVISION_CLIENTE]).toEqual([
      'Mira cada foto. Tócala para verla en grande.',
      'Debajo de cada foto están los daños que anotó tu conductor. Si alguno no coincide con tu vehículo, márcalo.',
      'Al final, acepta el reporte o dinos que no estás de acuerdo.',
    ]);
  });

  it('un resumen en palabras de lo que anotó el conductor (singular y plural, y sin daños)', () => {
    const h = (fotoId: string) => ({ fotoId }) as never;
    expect(resumenParaCliente([])).toBe('Tu conductor no anotó daños en tu vehículo.');
    expect(resumenParaCliente([h('a')])).toBe('Tu conductor anotó 1 daño en 1 foto.');
    expect(resumenParaCliente([h('a'), h('a'), h('b')])).toBe('Tu conductor anotó 3 daños en 2 fotos.');
    expect(resumenParaCliente(undefined as never)).toBe('Tu conductor no anotó daños en tu vehículo.');
  });
});

// HU15 · T38 · RH15-28…32. La respuesta del CLIENTE al reporte: aceptar (con o sin correcciones) o «No estoy de acuerdo», que EXIGE detalle (un comentario, una marca
// «no coincide» o algo agregado). Puro, en español, y lo que se manda al servidor sale solo de aquí.
const base = (cambios: Partial<BorradorRespuesta> = {}): BorradorRespuesta => ({ comentario: '', marcas: {}, agregados: [], ...cambios });
const FEO = /NaN|undefined|null|\[object/;

describe('validarRespuestaCliente: aceptar', () => {
  it('se puede aceptar sin nada más', () => {
    expect(validarRespuestaCliente(true, base())).toEqual({ valido: true, error: null });
  });

  it('también con correcciones y comentarios (aceptar con correcciones)', () => {
    expect(validarRespuestaCliente(true, base({ comentario: 'Está bien', marcas: { h1: { noCoincide: true, comentario: '' } } })).valido).toBe(true);
  });
});

describe('validarRespuestaCliente: «No estoy de acuerdo» exige detalle', () => {
  const MENSAJE = 'Para no aceptar el reporte, indica qué no coincide o escribe un comentario.';

  it('sin comentario, sin marcas y sin agregados → no es válido, con el mensaje claro', () => {
    expect(validarRespuestaCliente(false, base())).toEqual({ valido: false, error: MENSAJE });
  });

  it('los espacios no cuentan como comentario', () => {
    expect(validarRespuestaCliente(false, base({ comentario: '    ' })).valido).toBe(false);
  });

  it('basta UNA de las tres cosas: un comentario general, un «no coincide» o un hallazgo agregado', () => {
    expect(validarRespuestaCliente(false, base({ comentario: 'No veo ese rayón' })).valido).toBe(true);
    expect(validarRespuestaCliente(false, base({ marcas: { h1: { noCoincide: true, comentario: '' } } })).valido).toBe(true);
    expect(validarRespuestaCliente(false, base({ agregados: [{ fotoId: 'f1', tipo: 'rayon' }] })).valido).toBe(true);
  });

  it('un comentario sobre un hallazgo (sin marcar «no coincide») también cuenta como detalle', () => {
    expect(validarRespuestaCliente(false, base({ marcas: { h1: { noCoincide: false, comentario: 'Esto es de antes' } } })).valido).toBe(true);
  });

  it('una marca vacía (sin «no coincide» ni comentario) NO cuenta', () => {
    expect(validarRespuestaCliente(false, base({ marcas: { h1: { noCoincide: false, comentario: '  ' } } })).valido).toBe(false);
  });
});

describe('validarRespuestaCliente: límites', () => {
  it('el comentario general admite hasta 500 caracteres', () => {
    expect(LIMITE_COMENTARIO_GENERAL).toBe(500);
    expect(validarRespuestaCliente(true, base({ comentario: 'x'.repeat(500) })).valido).toBe(true);
    expect(validarRespuestaCliente(true, base({ comentario: 'x'.repeat(501) }))).toEqual({ valido: false, error: 'El comentario puede tener hasta 500 caracteres.' });
  });

  it('el comentario de un hallazgo admite hasta 280', () => {
    expect(validarRespuestaCliente(true, base({ marcas: { h1: { noCoincide: true, comentario: 'x'.repeat(281) } } }))).toEqual({
      valido: false,
      error: 'El comentario de un hallazgo puede tener hasta 280 caracteres.',
    });
  });

  it('se pueden agregar hasta 20 hallazgos', () => {
    expect(MAXIMO_AGREGADOS).toBe(20);
    const agregados = (n: number) => Array.from({ length: n }, () => ({ fotoId: 'f1', tipo: 'rayon' as const }));
    expect(validarRespuestaCliente(true, base({ agregados: agregados(20) })).valido).toBe(true);
    expect(validarRespuestaCliente(true, base({ agregados: agregados(21) })).valido).toBe(false);
  });
});

describe('construirEntradaRespuesta: lo que se manda al servidor', () => {
  it('aceptar sin nada: solo { aceptar: true }', () => {
    expect(construirEntradaRespuesta(true, base())).toEqual({ aceptar: true });
  });

  it('manda el comentario limpio, las marcas con «no coincide» o comentario, y los hallazgos agregados', () => {
    const e = construirEntradaRespuesta(
      false,
      base({
        comentario: '  No veo ese rayón  ',
        marcas: { h1: { noCoincide: true, comentario: ' No está ' }, h2: { noCoincide: false, comentario: '' }, h3: { noCoincide: false, comentario: 'Antes ya estaba' } },
        agregados: [{ fotoId: 'f2', tipo: 'golpe', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: ' Falta este ' }],
      }),
    );
    expect(e).toEqual({
      aceptar: false,
      comentario: 'No veo ese rayón',
      marcas: [
        { hallazgoId: 'h1', noCoincide: true, comentario: 'No está' },
        { hallazgoId: 'h3', noCoincide: false, comentario: 'Antes ya estaba' },
      ],
      agregados: [{ fotoId: 'f2', tipo: 'golpe', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: 'Falta este' }],
    });
  });

  it('una marca vacía no se manda; sin comentario no hay clave de comentario', () => {
    const e = construirEntradaRespuesta(true, base({ marcas: { h2: { noCoincide: false, comentario: '' } } }));
    expect(e).toEqual({ aceptar: true });
    expect(Object.keys(e)).not.toContain('marcas');
    expect(Object.keys(e)).not.toContain('comentario');
  });

  it('con un borrador inválido lanza (nunca se manda a medias)', () => {
    expect(() => construirEntradaRespuesta(false, base())).toThrow();
    expect(() => construirEntradaRespuesta(true, base({ comentario: 'x'.repeat(600) }))).toThrow();
  });
});

describe('textoEstadoParaCliente: lo que lee el cliente del estado del reporte (sin datos técnicos)', () => {
  it.each([
    ['enviado_cliente', false, 'Revisa el reporte y responde: acéptalo o dinos qué no coincide.'],
    ['enviado_cliente', true, 'Te enviamos el reporte hace más de 24 horas y sigue esperando tu respuesta.'],
    ['aceptado', false, TEXTO_ACEPTADO_POR_CLIENTE],
    ['con_discrepancia', false, 'Dijiste que no estabas de acuerdo. El conductor revisará lo que marcaste y te enviará una versión nueva.'],
  ])('%s (sin respuesta: %s) → «%s»', (estado, sinRespuesta, texto) => {
    expect(textoEstadoParaCliente(estado, sinRespuesta)).toBe(texto);
  });

  it.each([undefined, null, '', 'generando', 'borrador_ia', 'reemplazado', 'raro', 3])('el estado %j no tiene texto (el cliente no ve borradores)', (estado) => {
    expect(textoEstadoParaCliente(estado, false)).toBeNull();
  });

  it('ningún texto muestra NaN, undefined ni null', () => {
    for (const e of ['enviado_cliente', 'aceptado', 'con_discrepancia']) expect(textoEstadoParaCliente(e, true) ?? '').not.toMatch(FEO);
  });
});
