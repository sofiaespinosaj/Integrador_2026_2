import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { ObtenerLavaderoPorIdUseCase } from './obtener-lavadero-por-id.use-case.js';
import { ListarTiposPorLavaderoUseCase } from './listar-tipos-por-lavadero.use-case.js';
import type { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero, TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';

describe('Casos de uso de Lavaderos', () => {
  const mockLavadero: Lavadero = {
    id: 'lav-1',
    nombre: 'AutoSpa Palogrande',
    direccion: 'Cra 23',
    latitud: 5.05,
    longitud: -75.48,
    telefono: '3101234567',
    horarios: '07:00 - 18:00',
    estado: 'activo',
    fotoUrl: 'https://example.com/foto.jpg',
    visibleEnCatalogo: true,
    createdAt: new Date(),
  };

  const mockTipos: TipoLavadoEstablecimiento[] = [
    {
      id: 'tipo-1',
      nombre: 'Lavado Espuma Activa',
      descripcion: 'Lavado completo',
      precioBase: 35000,
      duracionMinutos: 40,
      lavaderoId: 'lav-1',
    },
  ];

  const repoMock: LavaderosRepositorio = {
    listarActivos: vi.fn().mockResolvedValue([mockLavadero]),
    obtenerPorId: vi.fn().mockImplementation(async (id: string) => {
      if (id === 'lav-1') return mockLavadero;
      if (id === 'lav-inactivo') return { ...mockLavadero, id, estado: 'inactivo' };
      return null;
    }),
    listarTiposPorLavadero: vi.fn().mockResolvedValue(mockTipos),
  };

  describe('ObtenerLavaderoPorIdUseCase', () => {
    const useCase = new ObtenerLavaderoPorIdUseCase(repoMock);

    it('devuelve el lavadero si existe y está activo', async () => {
      const res = await useCase.execute('lav-1', 'fake-token');
      expect(res.id).toBe('lav-1');
      expect(res.nombre).toBe('AutoSpa Palogrande');
    });

    it('lanza NotFoundException si no existe', async () => {
      await expect(useCase.execute('no-existe', 'fake-token')).rejects.toThrow(NotFoundException);
    });

    it('lanza NotFoundException si está inactivo', async () => {
      await expect(useCase.execute('lav-inactivo', 'fake-token')).rejects.toThrow(NotFoundException);
    });
  });

  describe('ListarTiposPorLavaderoUseCase', () => {
    const useCase = new ListarTiposPorLavaderoUseCase(repoMock);

    it('devuelve los tipos si el lavadero existe y está activo', async () => {
      const res = await useCase.execute('lav-1', 'fake-token');
      expect(res).toHaveLength(1);
      expect(res[0].nombre).toBe('Lavado Espuma Activa');
      expect(res[0].duracionMinutos).toBe(40);
    });

    it('lanza NotFoundException si el lavadero no existe', async () => {
      await expect(useCase.execute('no-existe', 'fake-token')).rejects.toThrow(NotFoundException);
    });
  });
});
