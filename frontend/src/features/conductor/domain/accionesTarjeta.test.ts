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
