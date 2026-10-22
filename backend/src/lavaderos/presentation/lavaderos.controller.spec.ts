import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { LavaderosController } from './lavaderos.controller.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import type { Lavadero, TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';

describe('LavaderosController (HU20)', () => {
  const controllerCode = readFileSync(join(import.meta.dirname, 'lavaderos.controller.ts'), 'utf8');

  it('los endpoints de gestión de lavadero y catálogo requieren rol lavadero o admin', () => {
    const rolesMatch = controllerCode.match(/@Roles\('lavadero',\s*'admin'\)/g);
    expect(rolesMatch).not.toBeNull();
    // 4 endpoints: mi-lavadero, POST /lavaderos, PATCH :id/estado, POST :id/tipos-lavado
    expect(rolesMatch!.length).toBeGreaterThanOrEqual(4);
  });

  const mockLavadero: Lavadero = {
    id: 'lav-1',
    nombre: 'AutoSpa Palogrande',
    direccion: 'Cra 23 # 62-10',
    latitud: 5.056,
    longitud: -75.489,
    telefono: '3101234567',
    horarios: 'Lunes a Sábado: 8am - 6pm',
    estado: 'activo',
    fotoUrl: 'https://storage/foto.jpg',
    visibleEnCatalogo: true,
    usuarioId: 'usr-lav-1',
    nit: '901234567-8',
    createdAt: new Date(),
  };

  const mockTipo: TipoLavadoEstablecimiento = {
    id: 'tipo-1',
    nombre: 'Lavado Premium',
    descripcion: 'Lavado detallado',
    precioBase: 45000,
    duracionMinutos: 50,
    lavaderoId: 'lav-1',
    activo: true,
  };

  const mockListarLavaderos = { execute: vi.fn() };
  const mockAsignarLavadero = { execute: vi.fn() };
  const mockObtenerLavaderoPorId = { execute: vi.fn() };
  const mockListarTiposPorLavadero = { execute: vi.fn() };
  const mockCrearLavadero = { execute: vi.fn() };
  const mockActualizarEstado = { execute: vi.fn() };
  const mockCrearTipoLavado = { execute: vi.fn() };
  const mockObtenerMiLavadero = { execute: vi.fn() };

  const controller = new LavaderosController(
    mockListarLavaderos as any,
    mockAsignarLavadero as any,
    mockObtenerLavaderoPorId as any,
    mockListarTiposPorLavadero as any,
    mockCrearLavadero as any,
    mockActualizarEstado as any,
    mockCrearTipoLavado as any,
    mockObtenerMiLavadero as any,
  );

  const mockUser = { id: 'usr-lav-1', role: 'lavadero' } as unknown as AuthUser;
  const mockReq = { accessToken: 'token-abc' } as unknown as RequestAutenticada;

  describe('obtenerMiLavadero', () => {
    it('devuelve el lavadero del usuario autenticado', async () => {
      mockObtenerMiLavadero.execute.mockResolvedValueOnce(mockLavadero);

      const res = await controller.obtenerMiLavadero(mockUser, mockReq);
      expect(mockObtenerMiLavadero.execute).toHaveBeenCalledWith('token-abc', 'usr-lav-1');
      expect(res.id).toBe('lav-1');
      expect(res.nombre).toBe('AutoSpa Palogrande');
      expect(res.nit).toBe('901234567-8');
    });

    it('lanza NotFoundException si el usuario no tiene ningún lavadero registrado', async () => {
      mockObtenerMiLavadero.execute.mockResolvedValueOnce(null);

      await expect(controller.obtenerMiLavadero(mockUser, mockReq)).rejects.toThrow(NotFoundException);
    });
  });

  describe('crear', () => {
    it('crea el lavadero asociado al usuario autenticado', async () => {
      const dto = {
        nombre: 'AutoSpa Palogrande',
        nit: '901234567-8',
        telefono: '3101234567',
        horarios: 'Lunes a Sábado: 8am - 6pm',
        direccion: 'Cra 23 # 62-10',
        latitud: 5.056,
        longitud: -75.489,
        fotoUrl: 'https://storage/foto.jpg',
      };
      mockCrearLavadero.execute.mockResolvedValueOnce(mockLavadero);

      const res = await controller.crear(mockUser, mockReq, dto);
      expect(mockCrearLavadero.execute).toHaveBeenCalledWith('token-abc', 'usr-lav-1', dto);
      expect(res.id).toBe('lav-1');
      expect(res.nombre).toBe('AutoSpa Palogrande');
    });
  });

  describe('actualizarEstado', () => {
    it('actualiza el estado y visibilidad del lavadero', async () => {
      const dto = { estado: 'activo' as const, visibleEnCatalogo: true };
      mockActualizarEstado.execute.mockResolvedValueOnce(mockLavadero);

      const res = await controller.actualizarEstado('lav-1', dto, mockReq);
      expect(mockActualizarEstado.execute).toHaveBeenCalledWith('token-abc', 'lav-1', 'activo', true);
      expect(res.estado).toBe('activo');
      expect(res.visibleEnCatalogo).toBe(true);
    });
  });

  describe('crearTipoLavado', () => {
    it('crea un nuevo paquete de lavado para el lavadero', async () => {
      const dto = {
        nombre: 'Lavado Premium',
        descripcion: 'Lavado detallado',
        precioBase: 45000,
        duracionMinutos: 50,
        activo: true,
      };
      mockCrearTipoLavado.execute.mockResolvedValueOnce(mockTipo);

      const res = await controller.crearTipoLavado('lav-1', dto, mockReq);
      expect(mockCrearTipoLavado.execute).toHaveBeenCalledWith('token-abc', 'lav-1', dto);
      expect(res.id).toBe('tipo-1');
      expect(res.nombre).toBe('Lavado Premium');
      expect(res.precioBase).toBe(45000);
      expect(res.duracionMinutos).toBe(50);
    });
  });
});
