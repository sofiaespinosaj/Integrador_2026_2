import { describe, it, expect } from 'vitest';
import {
  calcularDistanciaMetros,
  estaCercaDelLavadero,
  RADIO_GEOFENCE_LAVADERO_METROS,
} from './geofencing';

describe('geofencing - HU12', () => {
  const lavadero = {
    latitud: 5.0560,
    longitud: -75.4890,
  };

  it('calcula 0 metros para el mismo punto', () => {
    const dist = calcularDistanciaMetros(lavadero.latitud, lavadero.longitud, lavadero.latitud, lavadero.longitud);
    expect(dist).toBe(0);
  });

  it('detecta que está dentro del radio cuando está a menos de 50 metros', () => {
    // Desplazamiento aproximado de ~25 metros
    const posCerca = {
      latitud: 5.05615,
      longitud: -75.4891,
    };
    const res = estaCercaDelLavadero(posCerca, lavadero);
    expect(res.estaCerca).toBe(true);
    expect(res.distanciaMetros).toBeLessThanOrEqual(RADIO_GEOFENCE_LAVADERO_METROS);
  });

  it('detecta que está fuera del radio cuando está a más de 50 metros', () => {
    // Desplazamiento de ~150 metros
    const posLejos = {
      latitud: 5.0575,
      longitud: -75.4900,
    };
    const res = estaCercaDelLavadero(posLejos, lavadero);
    expect(res.estaCerca).toBe(false);
    expect(res.distanciaMetros).toBeGreaterThan(RADIO_GEOFENCE_LAVADERO_METROS);
  });
});
