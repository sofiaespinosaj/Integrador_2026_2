import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ObtenerLavaderoPorIdUseCase } from './obtener-lavadero-por-id.use-case.js';
import { ListarTiposPorLavaderoUseCase } from './listar-tipos-por-lavadero.use-case.js';
import { CrearLavaderoUseCase } from './crear-lavadero.use-case.js';
import { ActualizarLavaderoUseCase } from './actualizar-lavadero.use-case.js';
import { ActualizarEstadoLavaderoUseCase } from './actualizar-estado-lavadero.use-case.js';
import { CrearTipoLavadoUseCase } from './crear-tipo-lavado.use-case.js';
import { ActualizarTipoLavadoUseCase } from './actualizar-tipo-lavado.use-case.js';
import { EliminarTipoLavadoUseCase } from './eliminar-tipo-lavado.use-case.js';
import { ListarServiciosLavaderoUseCase } from './listar-servicios-lavadero.use-case.js';
import { ObtenerMiLavaderoUseCase } from './obtener-mi-lavadero.use-case.js';
import type { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero, ServicioLavaderoOperativo, TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';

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
    usuarioId: 'user-1',
    nit: '900123456-1',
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
      activo: true,
    },
  ];

  const repoMock: LavaderosRepositorio = {
    listarActivos: vi.fn().mockResolvedValue([mockLavadero]),
    obtenerPorId: vi.fn().mockImplementation(async (id: string) => {
      if (id === 'lav-1') return mockLavadero;
      if (id === 'lav-inactivo') return { ...mockLavadero, id, estado: 'inactivo' };
      return null;
    }),
    obtenerPropietario: vi.fn().mockResolvedValue({ usuarioId: 'user-1' }),
    obtenerPorUsuario: vi.fn().mockImplementation(async (_token: string, userId: string) => {
      if (userId === 'user-1') return mockLavadero;
      return null;
    }),
    listarTiposPorLavadero: vi.fn().mockResolvedValue(mockTipos),
    crear: vi.fn().mockImplementation(async (_token: string, datos: any) => ({
      ...datos,
      id: 'nuevo-lav-id',
      createdAt: new Date(),
    })),
    actualizar: vi.fn().mockImplementation(async (_token: string, id: string, datos: any) => ({
      ...mockLavadero,
      id,
      ...datos,
    })),
    actualizarEstado: vi.fn().mockImplementation(async (_token: string, id: string, estado: any, visible: boolean) => ({
      ...mockLavadero,
      id,
      estado,
      visibleEnCatalogo: visible,
    })),
    crearTipoLavado: vi.fn().mockImplementation(async (_token: string, datos: any) => ({
      ...datos,
      id: 'nuevo-tipo-id',
    })),
    actualizarTipoLavado: vi.fn().mockImplementation(async (_token: string, _lId: string, tipoId: string, datos: any) => ({
      ...mockTipos[0],
      id: tipoId,
      ...datos,
    })),
    eliminarTipoLavado: vi.fn().mockResolvedValue(undefined),
    listarServicios: vi.fn().mockResolvedValue([
      {
        id: 'serv-1',
        placaVehiculo: 'ABC1234',
        fechaHora: '2026-10-24T12:00:00Z',
        tipoLavado: { id: 'tipo-1', nombre: 'Lavado Espuma Activa' },
        estado: 'lavado_en_proceso',
        precio: 35000,
      },
    ]),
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

    it('devuelve los tipos si el lavadero está inactivo solo si el usuario es su dueño', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      const res = await useCase.execute('lav-inactivo', 'fake-token', userDuenio);
      expect(res).toHaveLength(1);
      expect(res[0].nombre).toBe('Lavado Espuma Activa');
    });

    it('devuelve los tipos si el lavadero está inactivo si el usuario es admin', async () => {
      const userAdmin = { id: 'admin-99', role: 'admin' } as any;
      const res = await useCase.execute('lav-inactivo', 'fake-token', userAdmin);
      expect(res).toHaveLength(1);
    });

    it('lanza BadRequestException si el lavadero está inactivo y el usuario es cliente u otro usuario', async () => {
      const userOtro = { id: 'user-2', role: 'cliente' } as any;
      await expect(useCase.execute('lav-inactivo', 'fake-token', userOtro)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lanza NotFoundException si el lavadero no existe', async () => {
      await expect(useCase.execute('no-existe', 'fake-token')).rejects.toThrow(NotFoundException);
    });
  });

  describe('CrearLavaderoUseCase (HU20)', () => {
    const useCase = new CrearLavaderoUseCase(repoMock);

    it('crea un lavadero con estado inactivo y no visible en catálogo inicialmente', async () => {
      const res = await useCase.execute('fake-token', 'user-nuevo', {
        nombre: 'Nuevo Lavadero ',
        nit: ' 901234567-8 ',
        telefono: ' 3110001122 ',
        horarios: ' 8am - 6pm ',
        direccion: ' Carrera 22 # 50-10 ',
        latitud: 5.06,
        longitud: -75.5,
        fotoUrl: 'https://storage/foto.jpg',
      });

      expect(repoMock.crear).toHaveBeenCalledWith('fake-token', expect.objectContaining({
        nombre: 'Nuevo Lavadero',
        nit: '901234567-8',
        telefono: '3110001122',
        horarios: '8am - 6pm',
        direccion: 'Carrera 22 # 50-10',
        estado: 'inactivo',
        visibleEnCatalogo: false,
        usuarioId: 'user-nuevo',
      }));
      expect(res.id).toBe('nuevo-lav-id');
    });

    it('lanza ConflictException si el usuario ya tiene un lavadero registrado', async () => {
      await expect(
        useCase.execute('fake-token', 'user-1', {
          nombre: 'Otro Lavadero',
          nit: '901234567-8',
          telefono: '3110001122',
          horarios: '8am - 6pm',
          direccion: 'Carrera 22 # 50-10',
          latitud: 5.06,
          longitud: -75.5,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('ActualizarEstadoLavaderoUseCase (HU20)', () => {
    const mockDatosBancariosServiceDefault = {
      validarTieneDatosRegistrados: vi.fn().mockResolvedValue(true),
    };
    const useCase = new ActualizarEstadoLavaderoUseCase(repoMock, mockDatosBancariosServiceDefault as any);

    it('actualiza el estado a activo y visible en catálogo', async () => {
      const res = await useCase.execute('fake-token', 'lav-1', 'activo', true);
      expect(repoMock.actualizarEstado).toHaveBeenCalledWith('fake-token', 'lav-1', 'activo', true);
      expect(res.estado).toBe('activo');
      expect(res.visibleEnCatalogo).toBe(true);
    });

    it('actualiza el estado a inactivo y oculto del catálogo', async () => {
      const res = await useCase.execute('fake-token', 'lav-1', 'inactivo', false);
      expect(repoMock.actualizarEstado).toHaveBeenCalledWith('fake-token', 'lav-1', 'inactivo', false);
      expect(res.estado).toBe('inactivo');
      expect(res.visibleEnCatalogo).toBe(false);
    });

    it('lanza BadRequestException si se intenta activar un lavadero sin tipos de lavado', async () => {
      vi.mocked(repoMock.listarTiposPorLavadero).mockResolvedValueOnce([]);
      await expect(
        useCase.execute('fake-token', 'lav-sin-servicios', 'activo', true),
      ).rejects.toThrow(BadRequestException);
    });

    it('bloquea la activación a activo si los datos bancarios no están aprobados por admin', async () => {
      const mockDatosBancariosService = {
        validarTieneDatosRegistrados: vi.fn().mockResolvedValue(false),
      };
      const useCaseConBancarios = new ActualizarEstadoLavaderoUseCase(
        repoMock,
        mockDatosBancariosService as any,
      );

      await expect(
        useCaseConBancarios.execute('fake-token', 'lav-1', 'activo', true),
      ).rejects.toThrow(BadRequestException);
      expect(mockDatosBancariosService.validarTieneDatosRegistrados).toHaveBeenCalledWith('user-1');
    });

    it('bloquea poner visibleEnCatalogo true si los datos bancarios no están aprobados aunque estado sea inactivo', async () => {
      const mockDatosBancariosService = {
        validarTieneDatosRegistrados: vi.fn().mockResolvedValue(false),
      };
      const useCaseConBancarios = new ActualizarEstadoLavaderoUseCase(
        repoMock,
        mockDatosBancariosService as any,
      );

      await expect(
        useCaseConBancarios.execute('fake-token', 'lav-1', 'inactivo', true),
      ).rejects.toThrow(BadRequestException);
      expect(mockDatosBancariosService.validarTieneDatosRegistrados).toHaveBeenCalledWith('user-1');
    });

    it('permite la activación a activo si los datos bancarios están aprobados por admin', async () => {
      const mockDatosBancariosService = {
        validarTieneDatosRegistrados: vi.fn().mockResolvedValue(true),
      };
      const useCaseConBancarios = new ActualizarEstadoLavaderoUseCase(
        repoMock,
        mockDatosBancariosService as any,
      );

      const res = await useCaseConBancarios.execute('fake-token', 'lav-1', 'activo', true);
      expect(res.estado).toBe('activo');
      expect(mockDatosBancariosService.validarTieneDatosRegistrados).toHaveBeenCalledWith('user-1');
    });
  });

  describe('CrearTipoLavadoUseCase (HU20)', () => {
    const useCase = new CrearTipoLavadoUseCase(repoMock);

    it('crea un tipo de lavado vinculado al lavadero especificado', async () => {
      const res = await useCase.execute('fake-token', 'lav-1', {
        nombre: 'Lavado Premium',
        descripcion: 'Detallado con cera',
        precioBase: 65000,
        duracionMinutos: 60,
        activo: true,
      });

      expect(repoMock.crearTipoLavado).toHaveBeenCalledWith('fake-token', {
        nombre: 'Lavado Premium',
        descripcion: 'Detallado con cera',
        precioBase: 65000,
        duracionMinutos: 60,
        lavaderoId: 'lav-1',
        activo: true,
      });
      expect(res.id).toBe('nuevo-tipo-id');
    });
  });

  describe('ObtenerMiLavaderoUseCase (HU20)', () => {
    const useCase = new ObtenerMiLavaderoUseCase(repoMock);

    it('devuelve el lavadero del usuario autenticado', async () => {
      const res = await useCase.execute('fake-token', 'user-1');
      expect(res).not.toBeNull();
      expect(res?.id).toBe('lav-1');
    });

    it('devuelve null si el usuario no tiene lavadero', async () => {
      const res = await useCase.execute('fake-token', 'user-sin-lavadero');
      expect(res).toBeNull();
    });
  });

  describe('ActualizarLavaderoUseCase (HU24 Criterio 1)', () => {
    const useCase = new ActualizarLavaderoUseCase(repoMock);

    it('permite al propietario actualizar los datos operativos del establecimiento', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      const res = await useCase.execute('fake-token', 'lav-1', userDuenio, {
        telefono: '3159998877',
        horarios: '08:00 - 19:00',
        direccion: 'Av Santander # 55-20',
        latitud: 5.065,
        longitud: -75.495,
      });

      expect(repoMock.actualizar).toHaveBeenCalledWith('fake-token', 'lav-1', expect.objectContaining({
        telefono: '3159998877',
        horarios: '08:00 - 19:00',
        direccion: 'Av Santander # 55-20',
        latitud: 5.065,
        longitud: -75.495,
      }));
      expect(res.telefono).toBe('3159998877');
    });

    it('permite al admin actualizar cualquier lavadero', async () => {
      const userAdmin = { id: 'admin-1', role: 'admin' } as any;
      const res = await useCase.execute('fake-token', 'lav-1', userAdmin, {
        telefono: '3123456789',
      });
      expect(res.telefono).toBe('3123456789');
    });

    it('lanza ForbiddenException si el usuario no es el dueño ni admin', async () => {
      const userOtro = { id: 'user-impostor', role: 'lavadero' } as any;
      await expect(
        useCase.execute('fake-token', 'lav-1', userOtro, { telefono: '3000000000' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lanza NotFoundException si el lavadero no existe', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      await expect(
        useCase.execute('fake-token', 'no-existe', userDuenio, { telefono: '3000000000' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('ActualizarTipoLavadoUseCase (HU24 Criterio 2)', () => {
    const useCase = new ActualizarTipoLavadoUseCase(repoMock);

    it('permite al dueño actualizar un paquete de su catálogo', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      const res = await useCase.execute('fake-token', 'lav-1', 'tipo-1', userDuenio, {
        nombre: 'Lavado Espuma Activa Plus',
        precioBase: 42000,
        duracionMinutos: 45,
        activo: true,
      });

      expect(repoMock.actualizarTipoLavado).toHaveBeenCalledWith('fake-token', 'lav-1', 'tipo-1', {
        nombre: 'Lavado Espuma Activa Plus',
        descripcion: undefined,
        precioBase: 42000,
        duracionMinutos: 45,
        activo: true,
      });
      expect(res.nombre).toBe('Lavado Espuma Activa Plus');
      expect(res.precioBase).toBe(42000);
    });

    it('lanza ForbiddenException si quien edita no es dueño ni admin', async () => {
      const userOtro = { id: 'user-impostor', role: 'lavadero' } as any;
      await expect(
        useCase.execute('fake-token', 'lav-1', 'tipo-1', userOtro, { precioBase: 10000 }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('EliminarTipoLavadoUseCase (HU24 Criterio 2)', () => {
    const useCase = new EliminarTipoLavadoUseCase(repoMock);

    it('permite al dueño eliminar un paquete de su lavadero', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      await useCase.execute('fake-token', 'lav-1', 'tipo-1', userDuenio);
      expect(repoMock.eliminarTipoLavado).toHaveBeenCalledWith('fake-token', 'lav-1', 'tipo-1');
    });

    it('lanza ForbiddenException si un tercero intenta eliminarlo', async () => {
      const userOtro = { id: 'user-impostor', role: 'lavadero' } as any;
      await expect(
        useCase.execute('fake-token', 'lav-1', 'tipo-1', userOtro),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('ListarServiciosLavaderoUseCase (HU24 Criterio 3)', () => {
    const useCase = new ListarServiciosLavaderoUseCase(repoMock);

    it('devuelve servicios para el dueño del lavadero', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      const res = await useCase.execute('fake-token', 'lav-1', userDuenio, 'activos');
      expect(repoMock.listarServicios).toHaveBeenCalledWith('fake-token', 'lav-1', 'activos');
      expect(res).toHaveLength(1);
      expect(res[0].placaVehiculo).toBe('ABC1234');
    });

    it('devuelve servicios en historial cuando el filtro es historial', async () => {
      const userDuenio = { id: 'user-1', role: 'lavadero' } as any;
      await useCase.execute('fake-token', 'lav-1', userDuenio, 'historial');
      expect(repoMock.listarServicios).toHaveBeenCalledWith('fake-token', 'lav-1', 'historial');
    });

    it('lanza ForbiddenException si no es dueño ni admin', async () => {
      const userOtro = { id: 'user-impostor', role: 'lavadero' } as any;
      await expect(
        useCase.execute('fake-token', 'lav-1', userOtro, 'activos'),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
