import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { consultarRutaMapbox } from './mapbox-directions';

describe('mapbox-directions - HU12', () => {
  const origen = { latitud: 5.0689, longitud: -75.5173 };
  const destino = { latitud: 5.0560, longitud: -75.4890 };

  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('devuelve la ruta decodificada con coordenadas GeoJSON, distancia y duración', async () => {
    const mockRespuesta = {
      routes: [
        {
          distance: 3500.6,
          duration: 480.2,
          geometry: {
            coordinates: [
              [-75.5173, 5.0689],
              [-75.5000, 5.0600],
              [-75.4890, 5.0560],
            ],
          },
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockRespuesta,
    } as any);

    const ruta = await consultarRutaMapbox(origen, destino);

    expect(ruta).not.toBeNull();
    expect(ruta?.distanciaMetros).toBe(3501);
    expect(ruta?.duracionMinutos).toBe(8);
    expect(ruta?.coordenadasGeoJson).toHaveLength(3);
    expect(ruta?.coordenadasGeoJson[0]).toEqual([-75.5173, 5.0689]);
  });

  it('devuelve null si la API responde con error HTTP', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    } as any);

    const ruta = await consultarRutaMapbox(origen, destino);
    expect(ruta).toBeNull();
  });

  it('devuelve null si alguna coordenada es inválida', async () => {
    const rutaInvalida = await consultarRutaMapbox(
      { latitud: NaN, longitud: -75.5173 },
      destino,
    );
    expect(rutaInvalida).toBeNull();
  });
});
