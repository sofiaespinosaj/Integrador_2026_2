import { describe, expect, it } from 'vitest';
import {
  ETIQUETAS_TIPO_PQRS,
  ETIQUETAS_ESTADO_PQRS,
  type TipoPqrs,
  type EstadoPqrs,
} from './tipos';

describe('PQRS Domain Tipos y Constantes', () => {
  it('contiene definiciones de estilo y etiquetas para todos los tipos de PQRS', () => {
    const tiposEsperados: TipoPqrs[] = ['peticion', 'queja', 'reclamo', 'sugerencia'];

    for (const tipo of tiposEsperados) {
      const config = ETIQUETAS_TIPO_PQRS[tipo];
      expect(config).toBeDefined();
      expect(typeof config.titulo).toBe('string');
      expect(config.titulo.length).toBeGreaterThan(0);
      expect(typeof config.descripcion).toBe('string');
      expect(config.descripcion.length).toBeGreaterThan(0);
      expect(config.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it('contiene definiciones de badge y color para todos los estados de PQRS', () => {
    const estadosEsperados: EstadoPqrs[] = ['abierto', 'en_proceso', 'resuelto', 'cerrado'];

    for (const estado of estadosEsperados) {
      const config = ETIQUETAS_ESTADO_PQRS[estado];
      expect(config).toBeDefined();
      expect(typeof config.texto).toBe('string');
      expect(config.texto.length).toBeGreaterThan(0);
      expect(config.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(config.bg).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
});
