import { describe, expect, it } from 'vitest';
import {
  accionesDeTarjeta,
  AYUDA_INICIAR_INSPECCION,
  SELLO_INSPECCION_COMPLETA,
  TEXTO_CONTINUAR_INSPECCION,
  TEXTO_INICIAR_INSPECCION,
  TEXTO_REVISAR_Y_CERRAR,
  TEXTO_VER_DETALLE,
  TEXTO_VER_FOTOS,
} from './accionesTarjeta';

// HU13 · T53. Qué botones muestra la tarjeta del conductor en cada estado. Solo interfaz: ninguna acción cambia el estado.
describe('accionesDeTarjeta', () => {
  it('conductor_asignado: el principal es «Ver detalle del servicio» (no promete una ruta) y no hay más', () => {
    const a = accionesDeTarjeta('conductor_asignado', null);
    expect(a.principal).toMatchObject({
      texto: TEXTO_VER_DETALLE,
      destino: 'detalle',
    });
    expect(a.secundaria).toBeNull();
    expect(a.ayuda).toBeNull();
    expect(a.sello).toBeNull();
    expect(JSON.stringify(a)).not.toMatch(/ruta|Gestionar/i);
  });

  it('en_camino_recogida: principal «Iniciar inspección del vehículo» con su ayuda; «Ver detalle del servicio» queda secundario', () => {
    const a = accionesDeTarjeta('en_camino_recogida', null);
    expect(a.principal).toMatchObject({
      texto: TEXTO_INICIAR_INSPECCION,
      destino: 'inspeccion',
    });
    // La ayuda ya se lee como texto aparte: la etiqueta del botón no la repite.
    expect(a.principal?.etiqueta).toBe(TEXTO_INICIAR_INSPECCION);
    expect(a.principal?.etiqueta).not.toContain(AYUDA_INICIAR_INSPECCION);
    expect(a.ayuda).toBe('Púlsalo cuando tengas el vehículo contigo');
    expect(a.secundaria).toMatchObject({
      texto: TEXTO_VER_DETALLE,
      destino: 'detalle',
    });
  });

  it('inspeccion_inicial con avance: «Continuar inspección (n/total)» principal y el detalle secundario', () => {
    const a = accionesDeTarjeta('inspeccion_inicial', {
      confirmados: 4,
      total: 10,
      cerrada: false,
    });
    expect(a.principal).toMatchObject({
      texto: 'Continuar inspección (4/10)',
      destino: 'inspeccion',
    });
    expect(a.secundaria).toMatchObject({
      texto: TEXTO_VER_DETALLE,
      destino: 'detalle',
    });
    expect(a.sello).toBeNull();
  });

  it('el avance se lee «n de total fotos obligatorias» en la etiqueta; el texto visible no cambia', () => {
    const p = accionesDeTarjeta('inspeccion_inicial', {
      confirmados: 3,
      total: 10,
      cerrada: false,
    }).principal;
    expect(p?.texto).toBe('Continuar inspección (3/10)');
    expect(p?.etiqueta).toBe(
      'Continuar inspección, 3 de 10 fotos obligatorias',
    );
    expect(p?.etiqueta.startsWith(TEXTO_CONTINUAR_INSPECCION)).toBe(true);
  });

  it('con todas las obligatorias confirmadas pero sin cerrar: «Revisar y cerrar inspección», no «Continuar (10/10)»', () => {
    const a = accionesDeTarjeta('inspeccion_inicial', {
      confirmados: 10,
      total: 10,
      cerrada: false,
    });
    expect(a.principal).toMatchObject({
      texto: TEXTO_REVISAR_Y_CERRAR,
      destino: 'inspeccion',
    });
    expect(a.principal?.etiqueta).toBe(
      'Revisar y cerrar inspección, 10 de 10 fotos obligatorias',
    );
    expect(a.principal?.texto).not.toMatch(/Continuar|10\/10/);
    expect(a.secundaria).toMatchObject({
      texto: TEXTO_VER_DETALLE,
      destino: 'detalle',
    });
    expect(a.sello).toBeNull();
  });

  it('«Revisar y cerrar» solo cuando faltan cero: con 9 de 10 sigue «Continuar inspección (9/10)»', () => {
    expect(
      accionesDeTarjeta('inspeccion_inicial', {
        confirmados: 9,
        total: 10,
        cerrada: false,
      }).principal?.texto,
    ).toBe('Continuar inspección (9/10)');
  });

  it('el total sale del avance, no está escrito a mano', () => {
    expect(
      accionesDeTarjeta('inspeccion_inicial', {
        confirmados: 0,
        total: 8,
        cerrada: false,
      }).principal?.texto,
    ).toBe('Continuar inspección (0/8)');
  });

  it('inspeccion_inicial sin avance (cargando o sin red): «Continuar inspección» sin cuenta inventada', () => {
    const a = accionesDeTarjeta('inspeccion_inicial', null);
    expect(a.principal?.texto).toBe('Continuar inspección');
    expect(a.principal?.texto).not.toMatch(/\d/);
  });

  it('inspección cerrada: etiqueta «Inspección completa» (no pulsable) y «Ver fotos» secundario; sin botón principal ni siguiente paso', () => {
    const a = accionesDeTarjeta('inspeccion_inicial', {
      confirmados: 10,
      total: 10,
      cerrada: true,
    });
    expect(a.sello).toBe(SELLO_INSPECCION_COMPLETA);
    expect(a.principal).toBeNull();
    expect(a.secundaria).toMatchObject({
      texto: TEXTO_VER_FOTOS,
      destino: 'inspeccion',
    });
    // La etiqueta accesible empieza por el texto visible.
    expect(a.secundaria?.etiqueta).toBe('Ver fotos de la inspección');
    expect(a.secundaria?.etiqueta.startsWith(TEXTO_VER_FOTOS)).toBe(true);
    expect(JSON.stringify(a)).not.toMatch(/lavadero|siguiente|continuar/i);
  });

  it.each([
    'en_camino_lavadero',
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
  ])('%s: solo «Ver detalle del servicio»', (estado) => {
    const a = accionesDeTarjeta(estado, {
      confirmados: 10,
      total: 10,
      cerrada: true,
    });
    expect(a.principal).toMatchObject({
      texto: TEXTO_VER_DETALLE,
      destino: 'detalle',
    });
    expect(a.secundaria).toBeNull();
    expect(a.sello).toBeNull();
  });

  it('todos los botones tienen texto y etiqueta de accesibilidad', () => {
    for (const estado of [
      'conductor_asignado',
      'en_camino_recogida',
      'inspeccion_inicial',
      'en_lavadero',
    ]) {
      for (const avance of [
        null,
        { confirmados: 1, total: 10, cerrada: false },
        { confirmados: 10, total: 10, cerrada: true },
      ]) {
        const a = accionesDeTarjeta(estado, avance);
        for (const b of [a.principal, a.secundaria]) {
          if (b) {
            expect(b.texto).toMatch(/\S/);
            expect(b.etiqueta).toMatch(/\S/);
            // La etiqueta empieza por el texto visible (sin su cifra entre paréntesis, que se lee como «n de total»).
            expect(
              b.etiqueta.startsWith(b.texto.replace(/ \(\d+\/\d+\)$/, '')),
            ).toBe(true);
          }
        }
      }
    }
  });
});

// HU15 · T36 · RH15-63, RH15-72. Con la inspección CERRADA y el estado del reporte conocido, la tarjeta ofrece el reporte de estado inicial como
// acción principal y dice en qué va. Sin dato del reporte (todavía cargando, sin red o no se pidió) la tarjeta queda EXACTAMENTE como en la HU13.
describe('accionesDeTarjeta con el reporte de estado inicial (HU15)', () => {
  const cerrada = { confirmados: 10, total: 10, cerrada: true };
  const tarjeta = (reporte: Parameters<typeof accionesDeTarjeta>[2]) => accionesDeTarjeta('inspeccion_inicial', cerrada, reporte);

  it('sin el estado del reporte (undefined o null) no cambia nada: sigue sin botón principal, con «Ver fotos» y el sello', () => {
    for (const reporte of [undefined, null]) {
      const a = tarjeta(reporte);
      expect(a.principal).toBeNull();
      expect(a.secundaria).toMatchObject({ texto: TEXTO_VER_FOTOS, destino: 'inspeccion' });
      expect(a.sello).toBe(SELLO_INSPECCION_COMPLETA);
      expect(a.ayuda).toBeNull();
    }
    expect(accionesDeTarjeta('inspeccion_inicial', cerrada)).toEqual(tarjeta(undefined));
  });

  it.each([
    [{ estado: null }, 'Elaborar reporte de estado inicial', 'Falta elaborar el reporte de estado inicial'],
    [{ estado: 'generando' }, 'Ver reporte de estado inicial', 'Generando reporte…'],
    [{ estado: 'borrador_ia' }, 'Revisar y enviar el reporte', 'Borrador por revisar'],
    [{ estado: 'borrador_manual' }, 'Revisar y enviar el reporte', 'Borrador por elaborar'],
    [{ estado: 'enviado_cliente' }, 'Ver reporte enviado', 'Enviado al cliente'],
    [{ estado: 'enviado_cliente', sinRespuesta: true }, 'Ver reporte enviado', 'El cliente no ha respondido'],
    [{ estado: 'con_discrepancia' }, 'Revisar respuesta del cliente', 'El cliente no estuvo de acuerdo'],
    [{ estado: 'aceptado' }, 'Ver reporte aceptado', 'Aceptado por el cliente'],
  ])('reporte %j → principal «%s» hacia el reporte, con la ayuda «%s»', (reporte, texto, ayuda) => {
    const a = tarjeta(reporte);
    expect(a.principal).toEqual({ texto, destino: 'reporte', etiqueta: texto });
    expect(a.ayuda).toBe(ayuda);
    // «Ver fotos» y el sello de la inspección se conservan.
    expect(a.secundaria).toMatchObject({ texto: TEXTO_VER_FOTOS, destino: 'inspeccion' });
    expect(a.sello).toBe(SELLO_INSPECCION_COMPLETA);
  });

  it('un estado raro del reporte no inventa nada: «Ver reporte de estado inicial» y un texto neutro', () => {
    const a = tarjeta({ estado: 'inventado' });
    expect(a.principal?.texto).toBe('Ver reporte de estado inicial');
    expect(a.ayuda).toBe('Estado desconocido');
  });

  it('el reporte solo se ofrece con la inspección CERRADA: antes de cerrar la tarjeta no cambia', () => {
    const sinCerrar = { confirmados: 10, total: 10, cerrada: false };
    expect(accionesDeTarjeta('inspeccion_inicial', sinCerrar, { estado: 'aceptado' })).toEqual(accionesDeTarjeta('inspeccion_inicial', sinCerrar));
    expect(accionesDeTarjeta('en_camino_recogida', null, { estado: 'aceptado' })).toEqual(accionesDeTarjeta('en_camino_recogida', null));
    expect(accionesDeTarjeta('en_lavadero', cerrada, { estado: 'aceptado' })).toEqual(accionesDeTarjeta('en_lavadero', cerrada));
  });

  it('la etiqueta accesible EMPIEZA por el texto visible y ningún texto muestra NaN, undefined ni null', () => {
    for (const estado of [null, 'generando', 'borrador_ia', 'borrador_manual', 'enviado_cliente', 'con_discrepancia', 'aceptado', 'raro']) {
      const a = tarjeta({ estado });
      expect(a.principal?.etiqueta.startsWith(a.principal?.texto ?? '?')).toBe(true);
      const mostrado = [a.principal?.texto, a.principal?.etiqueta, a.ayuda, a.sello, a.secundaria?.texto].filter(Boolean).join('|');
      expect(mostrado).not.toMatch(/NaN|undefined|null/);
    }
  });
});
