import { describe, expect, it } from 'vitest';
import { ESTADOS_CON_INSPECCION, MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR, destinoDeInspeccion } from './acceso';

// HU13 · T50. Qué hace el botón «Nueva Inspección» del panel del conductor: abre la inspección del servicio activo si está en
// camino a recoger o ya en inspección inicial; en cualquier otro caso avisa con un texto claro (nunca navega a la nada).
describe('destinoDeInspeccion', () => {
  it('con el servicio en camino a recoger → ruta de la inspección con «Iniciar inspección»', () => {
    expect(destinoDeInspeccion({ id: 's1', estado: 'en_camino_recogida' })).toEqual({
      pathname: '/inspeccion/[servicioId]',
      params: { servicioId: 's1', estado: 'en_camino_recogida' },
    });
  });

  it('con el servicio en inspección inicial → ruta de la inspección', () => {
    expect(destinoDeInspeccion({ id: 's1', estado: 'inspeccion_inicial' })).toEqual({
      pathname: '/inspeccion/[servicioId]',
      params: { servicioId: 's1', estado: 'inspeccion_inicial' },
    });
  });

  it.each([
    'solicitado',
    'conductor_asignado',
    'en_camino_lavadero',
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
    'vehiculo_entregado',
    'servicio_finalizado',
    'cancelado',
    '',
  ])('con el servicio en «%s» → no hay destino', (estado) => {
    expect(destinoDeInspeccion({ id: 's1', estado })).toBeNull();
  });

  it('sin servicio activo, o sin id, → no hay destino', () => {
    expect(destinoDeInspeccion(null)).toBeNull();
    expect(destinoDeInspeccion(undefined)).toBeNull();
    expect(destinoDeInspeccion({ id: '', estado: 'inspeccion_inicial' })).toBeNull();
  });

  it('los estados que abren la inspección son exactamente dos', () => {
    expect([...ESTADOS_CON_INSPECCION]).toEqual(['en_camino_recogida', 'inspeccion_inicial']);
  });

  it('el aviso está en español, sin texto técnico ni promesa de IA', () => {
    expect(MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR).toMatch(/servicio/i);
    expect(MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR).not.toMatch(/undefined|null|NaN|\bIA\b|inteligencia/i);
  });
});
