import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  buscarSugerenciasMapbox,
  formatearDireccionColombiana,
  geocodificarInversaMapbox,
  normalizarNomenclaturaColombiana,
  prepararConsultaMapbox,
} from './mapbox-geocoding';

describe('HU14 — Mapbox Geocoding & Nomenclatura Local (Frontend)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('formatearDireccionColombiana', () => {
    it('inserta el conector # si la dirección no lo tiene', () => {
      expect(formatearDireccionColombiana('Calle 57c 10c-8')).toBe('Calle 57c # 10c-8');
      expect(formatearDireccionColombiana('Carrera 23 45-12')).toBe('Carrera 23 # 45-12');
    });

    it('conserva el formato intacto si ya tiene #', () => {
      expect(formatearDireccionColombiana('Calle 57C # 10C - 08')).toBe('Calle 57C # 10C - 08');
    });
  });

  describe('normalizarNomenclaturaColombiana', () => {
    it('expande abreviaturas de tipo de vía y limpia el conector # para Mapbox', () => {
      expect(normalizarNomenclaturaColombiana('Cra 23 # 45-12')).toBe('Carrera 23 45-12');
      expect(normalizarNomenclaturaColombiana('cl. 57C # 10C - 20')).toBe('Calle 57C 10C - 20');
      expect(normalizarNomenclaturaColombiana('av. santander # 50-12')).toBe('Avenida santander 50-12');
      expect(normalizarNomenclaturaColombiana('dg 12 # 34-56')).toBe('Diagonal 12 34-56');
      expect(normalizarNomenclaturaColombiana('tv 72 Bis # 30 - 15')).toBe('Transversal 72 Bis 30 - 15');
    });

    it('elimina complementos de propiedad horizontal', () => {
      expect(normalizarNomenclaturaColombiana('Cra 23 # 45-12, torre 2 apto 501')).toBe('Carrera 23 45-12');
      expect(normalizarNomenclaturaColombiana('Calle 50 # 20-30 bloque A casa 4')).toBe('Calle 50 20-30');
    });

    it('normaliza ceros a la izquierda y maneja conectores pegados (#10C-08)', () => {
      expect(normalizarNomenclaturaColombiana('Calle 57C #10C-08')).toBe('Calle 57C 10C-8');
      expect(normalizarNomenclaturaColombiana('Carrera 24 Bis # 55A - 02')).toBe('Carrera 24 Bis 55A - 2');
    });
  });

  describe('prepararConsultaMapbox', () => {
    it('agrega contexto de Manizales, Caldas, Colombia si no viene especificado', () => {
      const q = prepararConsultaMapbox('Calle 57C #10C-08');
      expect(q).toBe('Calle 57C 10C-8, Manizales, Caldas, Colombia');
    });

    it('no duplica el nombre de la ciudad si ya está presente', () => {
      const q = prepararConsultaMapbox('Carrera 23, Manizales');
      expect(q).toBe('Carrera 23, Manizales');
    });
  });

  describe('buscarSugerenciasMapbox', () => {
    it('retorna arreglo vacío si la consulta tiene menos de 3 caracteres', async () => {
      const res = await buscarSugerenciasMapbox('Cl');
      expect(res).toEqual([]);
    });

    it('construye la petición y formatea el textoPrincipal con el conector #', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          features: [
            {
              id: 'address.123',
              text: 'Calle 57C',
              text_es: 'Calle 57C',
              address: '10c-8',
              place_name_es: 'Calle 57C 10c-8, 170002 Manizales, Caldas, Colombia',
              center: [-75.5173, 5.0689],
              context: [{ id: 'place.1', text: 'Manizales' }],
            },
          ],
        }),
      });
      global.fetch = mockFetch;

      const res = await buscarSugerenciasMapbox('Calle 57C #10C-08', { latitud: 5.0689, longitud: -75.5173 });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const urlLlamada = mockFetch.mock.calls[0][0] as string;
      expect(urlLlamada).toContain('country=co');
      expect(urlLlamada).toContain('autocomplete=true');
      expect(urlLlamada).toContain('proximity=-75.5173%2C5.0689');

      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('address.123');
      expect(res[0].textoPrincipal).toBe('Calle 57C # 10c-8');
      expect(res[0].coordenadas).toEqual({ latitud: 5.0689, longitud: -75.5173 });
      expect(res[0].estaEnManizales).toBe(true);
    });

    it('identifica cuando una sugerencia está fuera de Manizales', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          features: [
            {
              id: 'address.456',
              text: 'Carrera 7',
              address: '15-20',
              place_name_es: 'Carrera 7 15-20, Pereira, Risaralda, Colombia',
              center: [-75.6961, 4.8133], // Pereira
              context: [{ id: 'place.2', text: 'Pereira' }],
            },
          ],
        }),
      });
      global.fetch = mockFetch;

      const res = await buscarSugerenciasMapbox('Carrera 7 Pereira');
      expect(res[0].estaEnManizales).toBe(false);
      expect(res[0].textoPrincipal).toBe('Carrera 7 # 15-20');
    });
  });

  describe('geocodificarInversaMapbox', () => {
    it('obtiene la dirección formateada con # y barrio para un punto en Manizales', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          features: [
            {
              id: 'address.789',
              place_name_es: 'Carrera 23 45-12, Manizales, Caldas',
              text: 'Carrera 23',
              address: '45-12',
              context: [
                { id: 'neighborhood.1', text: 'Palogrande' },
                { id: 'place.1', text: 'Manizales' },
              ],
            },
          ],
        }),
      });
      global.fetch = mockFetch;

      const res = await geocodificarInversaMapbox(5.056, -75.489);

      expect(res.estaEnManizales).toBe(true);
      expect(res.direccion).toBe('Carrera 23 # 45-12');
      expect(res.barrio).toBe('Palogrande');
    });

    it('retorna fallback legible si no hay respuesta de feature', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ features: [] }),
      });
      global.fetch = mockFetch;

      const res = await geocodificarInversaMapbox(5.068, -75.517);
      expect(res.direccion).toContain('5.0680');
      expect(res.estaEnManizales).toBe(true);
    });
  });
});
