import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buscarCoordenadasNominatim } from './geocoding';

// Helper: construye un ítem de respuesta Nominatim con valores por defecto válidos
// (dentro de Manizales, con placeRank 26 → aproximada)
function item(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    lat: '5.0703',
    lon: '-75.5138',
    addresstype: 'road',
    type: 'residential',
    class: 'highway',
    place_rank: 26,
    ...overrides,
  };
}

// Helper: mockea fetch para devolver la lista de ítems dada
function mockFetch(...respuestas: (Record<string, unknown>[] | null)[]) {
  let llamada = 0;
  global.fetch = vi.fn(async () => {
    const data = respuestas[llamada] ?? [];
    llamada++;
    return {
      ok: true,
      json: async () => data,
    } as Response;
  });
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── Normalización de abreviaturas ─────────────────────────────────────────

describe('generarConsultasNominatim — normalización de abreviaturas', () => {
  it('expande "Cra" a "Carrera" y genera la intersección como primer candidato', async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return { ok: true, json: async () => [] } as Response;
    });

    await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(calls[0]).toContain('Carrera%2023%20con%20Calle%2045');
  });

  it('expande "Cl" a "Calle"', async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return { ok: true, json: async () => [] } as Response;
    });

    await buscarCoordenadasNominatim('Cl 50 # 25-10');

    expect(calls[0]).toContain('Calle%2050%20con%20Carrera%2025');
  });

  it('expande "Cll" a "Calle"', async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return { ok: true, json: async () => [] } as Response;
    });

    await buscarCoordenadasNominatim('Cll 30 # 10-5');
    expect(calls[0]).toContain('Calle%2030');
  });

  it('elimina complemento "torre 2" de la consulta', async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return { ok: true, json: async () => [] } as Response;
    });

    await buscarCoordenadasNominatim('Cra 23 # 45-12, torre 2');

    for (const url of calls) {
      expect(url.toLowerCase()).not.toContain('torre');
    }
  });

  it('elimina complemento "apto 502" de la consulta', async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return { ok: true, json: async () => [] } as Response;
    });

    await buscarCoordenadasNominatim('Calle 10 # 5-20, apto 502');

    for (const url of calls) {
      expect(url.toLowerCase()).not.toContain('apto');
    }
  });
});

// ─── Clasificación de calidad ───────────────────────────────────────────────

describe('buscarCoordenadasNominatim — clasificación de calidad', () => {
  it('building → calidad exacta', async () => {
    mockFetch([item({ addresstype: 'building', class: 'building', place_rank: 30 })]);

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('exacta');
    expect(res.coordenadas).toEqual({ latitud: 5.0703, longitud: -75.5138 });
    expect(res.mensaje).toContain('precisión');
  });

  it('place_rank >= 28 → calidad exacta', async () => {
    mockFetch([item({ place_rank: 28, addresstype: 'place', type: 'house' })]);

    const res = await buscarCoordenadasNominatim('Cra 5 # 8-22');

    expect(res.calidad).toBe('exacta');
  });

  it('vía residencial (place_rank 26) → calidad aproximada', async () => {
    mockFetch([item({ place_rank: 26, addresstype: 'road', class: 'highway' })]);

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('aproximada');
    expect(res.coordenadas?.latitud).toBe(5.0703);
    expect(res.mensaje).toContain('arrastra');
  });

  it('addresstype "city" → descartado, continúa al siguiente candidato', async () => {
    mockFetch(
      // primer candidato: centroide de ciudad (debe descartarse)
      [item({ lat: '5.0689', lon: '-75.5174', addresstype: 'city', type: 'city', place_rank: 12 })],
      // segundo candidato: intersección vial (válida)
      [item({ place_rank: 26 })],
    );

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('aproximada');
  });

  it('place_rank <= 16 → descartado aunque esté en la bounding box de Manizales', async () => {
    mockFetch(
      [item({ place_rank: 16, addresstype: 'administrative', type: 'administrative' })],
      [item({ place_rank: 26 })],
    );

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    // Debe haber ignorado el primero y aceptado el segundo
    expect(res.calidad).toBe('aproximada');
  });

  it('addresstype "administrative" → descartado', async () => {
    mockFetch(
      [item({ addresstype: 'administrative', type: 'administrative', place_rank: 14 })],
      [],
      [],
      [],
      [],
    );

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('no_encontrado');
  });

  it('coordenadas fuera de Manizales (Bogotá) → descartadas aunque tengan placeRank alto', async () => {
    mockFetch(
      [item({ lat: '4.6097', lon: '-74.0817', addresstype: 'road', place_rank: 26 })],
      [],
      [],
      [],
      [],
    );

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('no_encontrado');
  });

  it('todos los candidatos vacíos → no_encontrado sin coordenadas', async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => [],
    })) as unknown as typeof fetch;

    const res = await buscarCoordenadasNominatim('Calle Falsa 123');

    expect(res.calidad).toBe('no_encontrado');
    expect(res.coordenadas).toBeUndefined();
    expect(res.mensaje).toContain('mueve el mapa');
  });
});

// ─── Manejo de errores de red ───────────────────────────────────────────────

describe('buscarCoordenadasNominatim — manejo de errores de red', () => {
  it('fetch lanza excepción → se maneja con continue, el resultado final es no_encontrado', async () => {
    global.fetch = vi.fn(async () => {
      throw new TypeError('Network error');
    }) as unknown as typeof fetch;

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('no_encontrado');
    // El error se logueó de forma opaca (sin la dirección)
    expect(console.warn).toHaveBeenCalled();
    const args = (console.warn as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(args[0])).toMatch(/consulta #\d/);
    // La dirección procesada NO debe aparecer en ningún argumento
    expect(args.join(' ')).not.toContain('Carrera');
    expect(args.join(' ')).not.toContain('Calle');
  });

  it('fetch devuelve !ok → continúa al siguiente candidato sin lanzar', async () => {
    let llamada = 0;
    global.fetch = vi.fn(async () => {
      if (llamada++ === 0) return { ok: false, json: async () => [] } as Response;
      return { ok: true, json: async () => [item({ place_rank: 26 })] } as Response;
    }) as unknown as typeof fetch;

    const res = await buscarCoordenadasNominatim('Cra 23 # 45-12');

    expect(res.calidad).toBe('aproximada');
  });

  it('console.warn nunca emite la dirección del usuario, solo el índice del candidato', async () => {
    global.fetch = vi.fn(async () => {
      throw new Error('timeout');
    }) as unknown as typeof fetch;

    await buscarCoordenadasNominatim('Carrera 50 # 20-30, apto 101');

    for (const llamada of (console.warn as ReturnType<typeof vi.fn>).mock.calls) {
      const texto = llamada.join(' ');
      expect(texto).not.toContain('Carrera 50');
      expect(texto).not.toContain('apto');
      expect(texto).toMatch(/consulta #\d/);
    }
  });
});
