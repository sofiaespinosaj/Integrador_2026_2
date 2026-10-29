import { describe, it, expect } from 'vitest';
import {
  calcularFrecuenciaPromedioDias,
  evaluarClimaParaLavado,
  DIAS_PROMEDIO_POR_DEFECTO,
  type ServicioCompletado,
  type PronosticoClimaItem,
} from './recordatorio.js';

describe('HU39 - Reglas de Negocio de Recordatorios Predictivos', () => {
  describe('calcularFrecuenciaPromedioDias', () => {
    it('retorna la frecuencia por defecto cuando hay 0 o 1 servicio histórico', () => {
      expect(calcularFrecuenciaPromedioDias([])).toBe(DIAS_PROMEDIO_POR_DEFECTO);

      const unServicio: ServicioCompletado[] = [
        {
          id: 'svc-1',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-01T10:00:00Z',
        },
      ];
      expect(calcularFrecuenciaPromedioDias(unServicio)).toBe(DIAS_PROMEDIO_POR_DEFECTO);
    });

    it('calcula correctamente el promedio de días entre 2 servicios consecutivos', () => {
      const servicios: ServicioCompletado[] = [
        {
          id: 'svc-1',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-01T10:00:00Z',
        },
        {
          id: 'svc-2',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-15T10:00:00Z', // 14 días después
        },
      ];
      expect(calcularFrecuenciaPromedioDias(servicios)).toBe(14);
    });

    it('calcula correctamente el promedio de días entre múltiples servicios consecutivos', () => {
      const servicios: ServicioCompletado[] = [
        {
          id: 'svc-1',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-01T10:00:00Z',
        },
        {
          id: 'svc-2',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-11T10:00:00Z', // +10 días
        },
        {
          id: 'svc-3',
          clienteId: 'cli-1',
          fechaHoraRecogida: '2026-10-21T10:00:00Z', // +10 días (total 20 días / 2 = 10)
        },
      ];
      expect(calcularFrecuenciaPromedioDias(servicios)).toBe(10);
    });
  });

  describe('evaluarClimaParaLavado', () => {
    it('retorna no favorable si la lista de pronóstico es vacía o nula (clima caído o sin datos)', () => {
      const resultadoVacio = evaluarClimaParaLavado([]);
      expect(resultadoVacio.favorable).toBe(false);
      expect(resultadoVacio.motivoPostergacion).toBeDefined();

      const resultadoNulo = evaluarClimaParaLavado(null);
      expect(resultadoNulo.favorable).toBe(false);
      expect(resultadoNulo.motivoPostergacion).toBeDefined();
    });

    it('pospone si algún intervalo dentro del horizonte presenta código de lluvia (5xx)', () => {
      const pronosticoConLluvia: PronosticoClimaItem[] = [
        {
          weather: [{ id: 800, main: 'Clear', description: 'cielo claro' }],
          pop: 0.1,
        },
        {
          weather: [{ id: 500, main: 'Rain', description: 'lluvia ligera' }],
          pop: 0.7,
        },
      ];

      const resultado = evaluarClimaParaLavado(pronosticoConLluvia);
      expect(resultado.favorable).toBe(false);
      expect(resultado.motivoPostergacion).toContain('lluvia ligera');
    });

    it('pospone si hay código de tormenta (2xx)', () => {
      const pronosticoTormenta: PronosticoClimaItem[] = [
        {
          weather: [{ id: 211, main: 'Thunderstorm', description: 'tormenta' }],
          pop: 0.5,
        },
      ];

      const resultado = evaluarClimaParaLavado(pronosticoTormenta);
      expect(resultado.favorable).toBe(false);
      expect(resultado.motivoPostergacion).toContain('tormenta');
    });

    it('pospone si la probabilidad de precipitación (pop) es alta aunque no tenga código de lluvia aún', () => {
      const pronosticoNubladoConAltaPop: PronosticoClimaItem[] = [
        {
          weather: [{ id: 803, main: 'Clouds', description: 'muy nuboso' }],
          pop: 0.55,
        },
      ];

      const resultado = evaluarClimaParaLavado(pronosticoNubladoConAltaPop);
      expect(resultado.favorable).toBe(false);
    });

    it('es favorable si no hay lluvia ni tormentas en el horizonte', () => {
      const pronosticoDespejado: PronosticoClimaItem[] = [
        {
          weather: [{ id: 800, main: 'Clear', description: 'cielo claro' }],
          pop: 0.05,
        },
        {
          weather: [{ id: 801, main: 'Clouds', description: 'algo de nubes' }],
          pop: 0.1,
        },
      ];

      const resultado = evaluarClimaParaLavado(pronosticoDespejado);
      expect(resultado.favorable).toBe(true);
      expect(resultado.descripcion).toBe('Cielo claro');
    });

    it('es favorable si la lluvia ligera tiene probabilidad baja menor al umbral (ej: 24%)', () => {
      const pronosticoLluviaBajaProbabilidad: PronosticoClimaItem[] = [
        {
          weather: [{ id: 500, main: 'Rain', description: 'lluvia ligera' }],
          pop: 0.24,
        },
      ];

      const resultado = evaluarClimaParaLavado(pronosticoLluviaBajaProbabilidad, 0.5);
      expect(resultado.favorable).toBe(true);
    });

    it('obedece estrictamente el umbral configurado por parámetro (sin valores quemados)', () => {
      const pronosticoIntermedio: PronosticoClimaItem[] = [
        {
          weather: [{ id: 200, main: 'Thunderstorm', description: 'tormenta' }],
          pop: 0.35,
        },
      ];

      // Con umbral de 0.5 (50%), pop de 0.35 (35%) NO pospone
      expect(evaluarClimaParaLavado(pronosticoIntermedio, 0.5).favorable).toBe(true);

      // Con umbral estricto de 0.3 (30%), pop de 0.35 (35%) SÍ pospone
      expect(evaluarClimaParaLavado(pronosticoIntermedio, 0.3).favorable).toBe(false);
    });
  });
});
