import { describe, expect, it } from 'vitest';
import {
  conteoObligatorios,
  esperaEnTexto,
  etiquetaAvance,
  primerAnguloPendiente,
  puedeReintentarSubida,
  resumenDeAvance,
  textoAdvertencias,
  textoIntento,
  textoRotacion,
  tituloAngulo,
} from './inspeccion';
import type { AnguloVista, VistaInspeccion } from './tipos';

// HU13 · T40 · RF-43, RF-47. Dominio puro de la app: lo que se muestra en la lista de ángulos y en el resumen. Nunca produce
// «NaN», «undefined» ni «null» en pantalla, aunque falten datos.
const angulo = (parcial: Partial<AnguloVista> & { id: string }): AnguloVista => ({
  etiqueta: parcial.id,
  instruccion: 'Toma la foto',
  obligatorio: true,
  orientacion: 'apaisada',
  silueta: 'frente',
  orden: 1,
  estado: 'pendiente',
  fotoId: null,
  intento: null,
  aceptable: null,
  problemas: [],
  conAdvertencias: false,
  ...parcial,
});
const vista = (angulos: AnguloVista[], extra: Partial<VistaInspeccion> = {}): VistaInspeccion => ({
  servicioId: 's1',
  iniciada: true,
  cerrada: false,
  version: 1,
  angulos,
  puedeCerrar: false,
  faltan: [],
  ...extra,
});
const TEXTO_PROHIBIDO = /undefined|null|NaN|\[object/;

describe('etiquetaAvance', () => {
  it('nombra en español los cuatro estados de un ángulo', () => {
    expect(etiquetaAvance('pendiente')).toBe('Pendiente');
    expect(etiquetaAvance('tomada')).toBe('Por confirmar');
    expect(etiquetaAvance('confirmada')).toBe('Confirmada');
    expect(etiquetaAvance('con_advertencia')).toBe('Confirmada con avisos');
  });
  it('un estado desconocido cae en «Pendiente», nunca en texto técnico', () => {
    expect(etiquetaAvance('rara' as never)).toBe('Pendiente');
    expect(etiquetaAvance(undefined as never)).toBe('Pendiente');
  });
});

describe('conteoObligatorios y resumenDeAvance', () => {
  const v = vista([
    angulo({ id: 'frontal', estado: 'confirmada' }),
    angulo({ id: 'trasera', estado: 'con_advertencia' }),
    angulo({ id: 'capo', estado: 'tomada' }),
    angulo({ id: 'tablero', estado: 'pendiente' }),
    angulo({ id: 'baul', obligatorio: false, estado: 'confirmada' }),
  ]);

  it('cuenta solo los obligatorios y solo los confirmados (con o sin avisos)', () => {
    expect(conteoObligatorios(v)).toEqual({ confirmados: 2, total: 4 });
  });

  it('el resumen está en español y los opcionales no se mezclan', () => {
    expect(resumenDeAvance(v)).toBe('2 de 4 fotos obligatorias confirmadas');
  });

  it('todo confirmado dice que está listo para cerrar', () => {
    const lista = vista([angulo({ id: 'a', estado: 'confirmada' }), angulo({ id: 'b', estado: 'con_advertencia' })], { puedeCerrar: true });
    expect(resumenDeAvance(lista)).toBe('Todas las fotos obligatorias están confirmadas');
  });

  it('una inspección cerrada lo dice', () => {
    expect(resumenDeAvance(vista([angulo({ id: 'a', estado: 'confirmada' })], { cerrada: true }))).toBe('Inspección cerrada');
  });

  it('sin ángulos obligatorios no divide por cero ni muestra NaN', () => {
    const sin = vista([angulo({ id: 'baul', obligatorio: false })]);
    expect(conteoObligatorios(sin)).toEqual({ confirmados: 0, total: 0 });
    expect(resumenDeAvance(sin)).not.toMatch(TEXTO_PROHIBIDO);
  });

  it('una vista vacía o nula no rompe', () => {
    expect(conteoObligatorios(null)).toEqual({ confirmados: 0, total: 0 });
    expect(resumenDeAvance(null)).toBe('Aún no hay fotos');
    expect(conteoObligatorios({ ...v, angulos: undefined as never })).toEqual({ confirmados: 0, total: 0 });
  });
});

describe('primerAnguloPendiente', () => {
  it('devuelve el primer obligatorio sin confirmar, en el orden de la plantilla', () => {
    const v = vista([
      angulo({ id: 'frontal', orden: 1, estado: 'confirmada' }),
      angulo({ id: 'capo', orden: 5, estado: 'pendiente' }),
      angulo({ id: 'trasera', orden: 2, estado: 'pendiente' }),
    ]);
    expect(primerAnguloPendiente(v)?.id).toBe('trasera');
  });

  it('un ángulo «tomado» sin confirmar cuenta como pendiente de confirmar', () => {
    const v = vista([angulo({ id: 'frontal', orden: 1, estado: 'confirmada' }), angulo({ id: 'trasera', orden: 2, estado: 'tomada' })]);
    expect(primerAnguloPendiente(v)?.id).toBe('trasera');
  });

  it('con todos los obligatorios hechos pasa a los opcionales pendientes; si no hay, devuelve null', () => {
    const v = vista([angulo({ id: 'frontal', estado: 'confirmada' }), angulo({ id: 'baul', obligatorio: false, orden: 12 })]);
    expect(primerAnguloPendiente(v)?.id).toBe('baul');
    expect(primerAnguloPendiente(vista([angulo({ id: 'frontal', estado: 'confirmada' })]))).toBeNull();
    expect(primerAnguloPendiente(null)).toBeNull();
  });
});

describe('tituloAngulo y textoIntento', () => {
  it('marca los opcionales y no rotula los obligatorios', () => {
    expect(tituloAngulo(angulo({ id: 'frontal', etiqueta: 'Frente' }))).toBe('Frente');
    expect(tituloAngulo(angulo({ id: 'baul', etiqueta: 'Baúl', obligatorio: false }))).toBe('Baúl (opcional)');
  });
  it('la etiqueta vacía o ausente cae en un texto legible', () => {
    expect(tituloAngulo(angulo({ id: 'x', etiqueta: '' }))).toBe('Foto');
    expect(tituloAngulo(angulo({ id: 'x', etiqueta: undefined as never }))).toBe('Foto');
  });
  it('el intento solo se muestra desde el segundo y nunca como NaN', () => {
    expect(textoIntento(null)).toBe('');
    expect(textoIntento(1)).toBe('');
    expect(textoIntento(3)).toBe('Intento 3');
    expect(textoIntento(Number.NaN)).toBe('');
    expect(textoIntento(0)).toBe('');
  });
});

describe('textoRotacion (aviso para girar el celular)', () => {
  const GIRA = 'Gira el celular a horizontal.';

  it('en los ángulos apaisados pide girar el celular y explica cómo activar el giro en iPhone', () => {
    expect(textoRotacion('apaisada', 'ios')).toBe(`${GIRA} Si la pantalla no gira, desactiva el bloqueo de orientación en el Centro de control.`);
  });

  it('en Android explica cómo activar la rotación automática', () => {
    expect(textoRotacion('apaisada', 'android')).toBe(`${GIRA} Si la pantalla no gira, activa «Rotación automática» en el panel rápido.`);
  });

  it('con otra plataforma o una desconocida da la indicación general', () => {
    const general = `${GIRA} Si la pantalla no gira, activa la rotación automática de tu celular.`;
    for (const plataforma of ['web', 'windows', '', 'otra']) expect(textoRotacion('apaisada', plataforma)).toBe(general);
  });

  it('solo los ángulos apaisados lo necesitan: ruedas, asientos y baúl no muestran nada', () => {
    for (const o of ['cualquiera', 'vertical', '', 'otra'] as const) expect(textoRotacion(o, 'ios')).toBeNull();
    expect(textoRotacion(undefined as never, 'ios')).toBeNull();
  });

  it('nunca deja pasar valores técnicos: sin undefined, null ni NaN en el texto', () => {
    for (const p of ['ios', 'android', 'web', undefined as never, null as never]) {
      const t = textoRotacion('apaisada', p) ?? '';
      expect(t).not.toMatch(/undefined|null|NaN/);
      expect(t.endsWith('.')).toBe(true);
    }
  });
});

describe('textoAdvertencias', () => {
  it('une los textos de los avisos, en el orden en que llegan', () => {
    expect(
      textoAdvertencias([
        { codigo: 'BORROSA', texto: 'Se ve borrosa. Sostén firme el celular y repite.' },
        { codigo: 'OSCURA', texto: 'Está muy oscura. Busca más luz o enciende el flash.' },
      ]),
    ).toEqual(['Se ve borrosa. Sostén firme el celular y repite.', 'Está muy oscura. Busca más luz o enciende el flash.']);
  });
  it('descarta avisos sin texto y tolera null', () => {
    expect(textoAdvertencias([{ codigo: 'X', texto: '' }, { codigo: 'Y', texto: '  ' }])).toEqual([]);
    expect(textoAdvertencias(null)).toEqual([]);
    expect(textoAdvertencias(undefined)).toEqual([]);
  });
});

describe('esperaEnTexto', () => {
  it.each([
    [1, 'Espera 1 segundo'],
    [2, 'Espera 2 segundos'],
    [45, 'Espera 45 segundos'],
    [60, 'Espera 1 minuto'],
    [61, 'Espera 2 minutos'],
    [125, 'Espera 3 minutos'],
  ])('%i s → «%s»', (segundos, esperado) => {
    expect(esperaEnTexto(segundos)).toBe(esperado);
  });
  it.each([[0], [-5], [Number.NaN], [undefined], [null], ['10']])('un valor no válido (%s) cae en un texto genérico sin NaN', (v) => {
    const t = esperaEnTexto(v as never);
    expect(t).toBe('Espera unos segundos');
    expect(t).not.toMatch(TEXTO_PROHIBIDO);
  });
});

describe('puedeReintentarSubida', () => {
  it('reintenta solo ante red caída, tiempo agotado y errores del servidor (5xx)', () => {
    expect(puedeReintentarSubida({ status: undefined, hayRespuesta: false })).toBe(true);
    expect(puedeReintentarSubida({ status: 500, hayRespuesta: true })).toBe(true);
    expect(puedeReintentarSubida({ status: 503, hayRespuesta: true })).toBe(true);
    expect(puedeReintentarSubida({ status: 502, hayRespuesta: true })).toBe(true);
  });
  it('no reintenta los 4xx: la respuesta ya dice qué pasó (incluye 429, que pide esperar)', () => {
    for (const status of [400, 401, 403, 404, 409, 413, 415, 422, 429]) {
      expect(puedeReintentarSubida({ status, hayRespuesta: true }), String(status)).toBe(false);
    }
  });
  it('un 503 de «foto no se pudo guardar» sí se reintenta con la MISMA clave (lo decide quien llama)', () => {
    expect(puedeReintentarSubida({ status: 503, hayRespuesta: true })).toBe(true);
  });
});

describe('tipos de ángulo y silueta', () => {
  it('la vista de la plantilla de la HU13 trae las 8 siluetas que dibuja la app', async () => {
    const { SILUETAS } = await import('./tipos');
    expect([...SILUETAS].sort()).toEqual(['baul', 'capo', 'frente', 'interior', 'lateral', 'rueda', 'tablero', 'trasera']);
  });
});
