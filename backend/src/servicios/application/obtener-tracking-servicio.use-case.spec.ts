import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { ServicioTracking } from '../domain/servicio-tracking.js';
import { ObtenerTrackingServicioUseCase } from './obtener-tracking-servicio.use-case.js';

const MOCK_TRACKING: ServicioTracking = {
  servicioId: 'srv-1',
  estado: 'en_camino_recogida',
  recogida: {
    direccion: 'Calle 57c # 10c-8',
    latitud: 5.0689,
    longitud: -75.5173,
  },
  entrega: {
    direccion: 'Calle 57c # 10c-8',
    latitud: 5.0689,
    longitud: -75.5173,
  },
  indicacionesAcceso: 'Portón blanco',
  lavadero: {
    id: 'lav-1',
    nombre: 'AutoSpa Palogrande',
    direccion: 'Cra 23 # 62-10',
    latitud: 5.056,
    longitud: -75.489,
  },
  conductor: {
    id: 'cond-1',
    nombre: 'Carlos',
    apellido: 'Gómez',
    telefono: '3001234567',
    vehiculo: {
      placa: 'XYZ123',
      marca: 'Renault',
      linea: 'Logan',
    },
  },
  ultimaUbicacionConductor: {
    latitud: 5.067,
    longitud: -75.515,
    fechaHora: '2026-10-15T18:00:00.000Z',
  },
};

function armar(cliente: { id: string; identidadVerificada: boolean } | null, tracking: ServicioTracking | null) {
  const servicios = {
    buscarClientePorUsuario: vi.fn().mockResolvedValue(cliente),
    buscarTracking: vi.fn().mockResolvedValue(tracking),
  };
  const useCase = new ObtenerTrackingServicioUseCase(servicios as unknown as ServiciosRepositorio);
  return { useCase, servicios };
}

describe('ObtenerTrackingServicioUseCase', () => {
  it('obtiene los datos de seguimiento del servicio del cliente autenticado', async () => {
    const { useCase, servicios } = armar({ id: 'cli-1', identidadVerificada: true }, MOCK_TRACKING);
    const resultado = await useCase.execute('user-1', 'srv-1');

    expect(servicios.buscarClientePorUsuario).toHaveBeenCalledWith('user-1');
    expect(servicios.buscarTracking).toHaveBeenCalledWith('srv-1', 'cli-1');
    expect(resultado).toEqual(MOCK_TRACKING);
  });

  it('servicio inexistente o ajeno produce NotFoundException (404)', async () => {
    const { useCase } = armar({ id: 'cli-1', identidadVerificada: true }, null);
    await expect(useCase.execute('user-1', 'srv-ajeno')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('usuario sin perfil de cliente produce ForbiddenException (403)', async () => {
    const { useCase, servicios } = armar(null, null);
    await expect(useCase.execute('user-sin-perfil', 'srv-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(servicios.buscarTracking).not.toHaveBeenCalled();
  });
});
