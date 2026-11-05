import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { LavaderosController } from './lavaderos.controller.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import type { Lavadero, ServicioLavaderoOperativo, TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';

describe('LavaderosController (HU20 & HU24)', () => {
  const controllerCode = readFileSync(join(import.meta.dirname, 'lavaderos.controller.ts'), 'utf8');

  it('los endpoints de gestión de lavadero y catálogo requieren rol lavadero o admin', () => {
    const rolesMatch = controllerCode.match(/@Roles\('lavadero',\s*'admin'\)/g);
    expect(rolesMatch).not.toBeNull();
    // Varios endpoints: mi-lavadero, POST /lavaderos, PATCH :id/estado, POST :id/tipos-lavado, PATCH mi-lavadero, etc.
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

  const mockServicioOperativo: ServicioLavaderoOperativo = {
    id: 'serv-1',
    placaVehiculo: 'XYZ123',
    vehiculo: {
      placa: 'XYZ123',
      marca: 'Mazda',
      linea: '3',
    },
    fechaHora: '2026-10-24T14:30:00.000Z',
    tipoLavado: {
      id: 'tipo-1',
      nombre: 'Lavado Premium',
    },
    estado: 'lavado_en_proceso',
    precio: 45000,
  };

  const mockListarLavaderos = { execute: vi.fn() };
  const mockAsignarLavadero = { execute: vi.fn() };
  const mockObtenerLavaderoPorId = { execute: vi.fn() };
  const mockListarTiposPorLavadero = { execute: vi.fn() };
  const mockCrearLavadero = { execute: vi.fn() };
  const mockActualizarLavadero = { execute: vi.fn() };
  const mockActualizarEstado = { execute: vi.fn() };
  const mockCrearTipoLavado = { execute: vi.fn() };
  const mockActualizarTipoLavado = { execute: vi.fn() };
  const mockEliminarTipoLavado = { execute: vi.fn() };
  const mockListarServiciosLavadero = { execute: vi.fn() };
  const mockObtenerMiLavadero = { execute: vi.fn() };
  const mockObtenerGananciasLavadero = { execute: vi.fn() };

  const controller = new LavaderosController(
    mockListarLavaderos as any,
    mockAsignarLavadero as any,
    mockObtenerLavaderoPorId as any,
    mockListarTiposPorLavadero as any,
    mockCrearLavadero as any,
    mockActualizarLavadero as any,
    mockActualizarEstado as any,
    mockCrearTipoLavado as any,
    mockActualizarTipoLavado as any,
    mockEliminarTipoLavado as any,
    mockListarServiciosLavadero as any,
    mockObtenerMiLavadero as any,
    mockObtenerGananciasLavadero as any,
  );

  const mockUser = { id: 'usr-lav-1', role: 'lavadero' } as unknown as AuthUser;
  const mockReq = { accessToken: 'token-abc' } as unknown as RequestAutenticada;

  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  describe('actualizarMiLavadero (HU24 Criterio 1)', () => {
    it('permite al encargado actualizar los datos operativos de su establecimiento', async () => {
      mockObtenerMiLavadero.execute.mockResolvedValueOnce(mockLavadero);
      mockActualizarLavadero.execute.mockResolvedValueOnce({
        ...mockLavadero,
        telefono: '3209876543',
        horarios: 'Lunes a Domingo: 8am - 8pm',
      });

      const dto = {
        telefono: '3209876543',
        horarios: 'Lunes a Domingo: 8am - 8pm',
      };

      const res = await controller.actualizarMiLavadero(mockUser, mockReq, dto);
      expect(mockActualizarLavadero.execute).toHaveBeenCalledWith('token-abc', 'lav-1', mockUser, dto);
      expect(res.telefono).toBe('3209876543');
      expect(res.horarios).toBe('Lunes a Domingo: 8am - 8pm');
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

  describe('CRUD Tipos de Lavado (HU24 Criterio 2)', () => {
    it('crearTipoLavado crea un nuevo paquete', async () => {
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
    });

    it('actualizarTipoLavado actualiza paquete existente', async () => {
      const dto = {
        nombre: 'Lavado Super Premium',
        precioBase: 50000,
        activo: true,
      };
      mockActualizarTipoLavado.execute.mockResolvedValueOnce({
        ...mockTipo,
        nombre: 'Lavado Super Premium',
        precioBase: 50000,
      });

      const res = await controller.actualizarTipoLavado('lav-1', 'tipo-1', mockUser, dto, mockReq);
      expect(mockActualizarTipoLavado.execute).toHaveBeenCalledWith(
        'token-abc',
        'lav-1',
        'tipo-1',
        mockUser,
        dto,
      );
      expect(res.nombre).toBe('Lavado Super Premium');
      expect(res.precioBase).toBe(50000);
    });

    it('eliminarTipoLavado elimina paquete', async () => {
      mockEliminarTipoLavado.execute.mockResolvedValueOnce(undefined);

      await controller.eliminarTipoLavado('lav-1', 'tipo-1', mockUser, mockReq);
      expect(mockEliminarTipoLavado.execute).toHaveBeenCalledWith(
        'token-abc',
        'lav-1',
        'tipo-1',
        mockUser,
      );
    });
  });

  describe('Visualización de Servicios Operativos (HU24 Criterio 3)', () => {
    it('listarMisServicios devuelve la lista de servicios filtrados sin exponer datos personales del cliente', async () => {
      mockObtenerMiLavadero.execute.mockResolvedValueOnce(mockLavadero);
      mockListarServiciosLavadero.execute.mockResolvedValueOnce([mockServicioOperativo]);

      const res = await controller.listarMisServicios(mockUser, mockReq, 'activos');
      expect(mockListarServiciosLavadero.execute).toHaveBeenCalledWith(
        'token-abc',
        'lav-1',
        mockUser,
        'activos',
      );
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('serv-1');
      expect(res[0].placaVehiculo).toBe('XYZ123');
      expect(res[0].estado).toBe('lavado_en_proceso');
      // Privacidad estricta: NO debe existir cliente ni campos personales
      expect((res[0] as any).cliente).toBeUndefined();
      expect((res[0] as any).telefonoCliente).toBeUndefined();
      expect((res[0] as any).correoCliente).toBeUndefined();
    });
  });

  describe('Resumen de Ganancias y Liquidaciones (HU22)', () => {
    it('delega en obtenerGananciasLavaderoUseCase al invocar obtenerMisGanancias', async () => {
      const mockResumen = {
        saldoPendiente: 16000,
        saldoLiquidado: 12000,
        totalGanado: 28000,
        serviciosCompletados: 2,
        liquidaciones: [],
      };
      mockObtenerGananciasLavadero.execute.mockResolvedValueOnce(mockResumen);

      const res = await controller.obtenerMisGanancias(mockUser);
      expect(mockObtenerGananciasLavadero.execute).toHaveBeenCalledWith(mockUser.id);
      expect(res).toEqual(mockResumen);
    });
  });
});
