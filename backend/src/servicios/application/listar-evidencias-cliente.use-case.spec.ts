import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ListarEvidenciasClienteUseCase } from './listar-evidencias-cliente.use-case.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('ListarEvidenciasClienteUseCase', () => {
  const clienteMock = { id: 'cliente-123', identidadVerificada: true };
  const servicioMock = {
    id: 'servicio-123',
    clienteId: 'cliente-123',
    estado: 'lavado_en_proceso',
    tipoLavado: { id: 'tl-1', nombre: 'Básico' },
    precio: 35000,
    vehiculo: { id: 'veh-1', placa: 'ABC123', marca: 'Mazda', linea: '3' },
    direccion: 'Calle 10 # 20',
    fechaHoraRecogida: '2026-10-20T10:00:00Z',
    indicacionesAcceso: null,
    creadoAt: '2026-10-20T08:00:00Z',
  };

  it('falla con 403 si el usuario no tiene perfil de cliente', async () => {
    const serviciosRepo = {
      buscarClientePorUsuario: vi.fn().mockResolvedValue(null),
      buscarDetalle: vi.fn(),
    } as unknown as ServiciosRepositorio;
    const evidenciasRepo = {
      listarPorServicio: vi.fn(),
    } as unknown as EvidenciasLavadoRepositorio;

    const useCase = new ListarEvidenciasClienteUseCase(serviciosRepo, evidenciasRepo);

    await expect(useCase.execute('user-sin-perfil', 'servicio-123')).rejects.toThrow(
      new ForbiddenException(MSG_SIN_PERFIL),
    );
  });

  it('falla con 404 (Anti-IDOR) si el servicio no existe o pertenece a otro cliente', async () => {
    const serviciosRepo = {
      buscarClientePorUsuario: vi.fn().mockResolvedValue(clienteMock),
      buscarDetalle: vi.fn().mockResolvedValue(null),
    } as unknown as ServiciosRepositorio;
    const evidenciasRepo = {
      listarPorServicio: vi.fn(),
    } as unknown as EvidenciasLavadoRepositorio;

    const useCase = new ListarEvidenciasClienteUseCase(serviciosRepo, evidenciasRepo);

    await expect(useCase.execute('user-123', 'servicio-ajeno')).rejects.toThrow(
      new NotFoundException(MSG_NO_ENCONTRADO),
    );
    expect(serviciosRepo.buscarDetalle).toHaveBeenCalledWith('servicio-ajeno', 'cliente-123');
    expect(evidenciasRepo.listarPorServicio).not.toHaveBeenCalled();
  });

  it('retorna las evidencias publicadas con sus URLs firmadas excluyendo las no publicadas', async () => {
    const serviciosRepo = {
      buscarClientePorUsuario: vi.fn().mockResolvedValue(clienteMock),
      buscarDetalle: vi.fn().mockResolvedValue(servicioMock),
    } as unknown as ServiciosRepositorio;

    const evidenciasRepo = {
      listarPorServicio: vi.fn().mockResolvedValue([
        {
          id: 'ev-1',
          servicioId: 'servicio-123',
          tipo: 'foto',
          archivoPath: 'servicios/servicio-123/foto1.jpg',
          urlFirmada: 'https://storage.example.com/signed-url-1',
          nota: 'Vehículo recibido',
          subidoPor: 'conductor-user-id',
          publicado: true,
          creadoAt: '2026-10-20T09:00:00Z',
        },
        {
          id: 'ev-2',
          servicioId: 'servicio-123',
          tipo: 'foto',
          archivoPath: 'servicios/servicio-123/foto-borrador.jpg',
          urlFirmada: 'https://storage.example.com/signed-url-2',
          nota: 'Borrador interno',
          subidoPor: 'conductor-user-id',
          publicado: false, // NO publicada
          creadoAt: '2026-10-20T09:05:00Z',
        },
        {
          id: 'ev-3',
          servicioId: 'servicio-123',
          tipo: 'video',
          archivoPath: 'servicios/servicio-123/video1.mp4',
          urlFirmada: 'https://storage.example.com/signed-url-3',
          nota: 'Enjuague con espuma',
          subidoPor: 'conductor-user-id',
          publicado: true,
          creadoAt: '2026-10-20T09:10:00Z',
        },
      ]),
    } as unknown as EvidenciasLavadoRepositorio;

    const useCase = new ListarEvidenciasClienteUseCase(serviciosRepo, evidenciasRepo);
    const resultado = await useCase.execute('user-123', 'servicio-123');

    expect(resultado).toHaveLength(2);
    expect(resultado[0]).toEqual({
      id: 'ev-1',
      servicioId: 'servicio-123',
      tipo: 'foto',
      urlFirmada: 'https://storage.example.com/signed-url-1',
      nota: 'Vehículo recibido',
      creadoAt: '2026-10-20T09:00:00Z',
    });
    expect(resultado[1]).toEqual({
      id: 'ev-3',
      servicioId: 'servicio-123',
      tipo: 'video',
      urlFirmada: 'https://storage.example.com/signed-url-3',
      nota: 'Enjuague con espuma',
      creadoAt: '2026-10-20T09:10:00Z',
    });
    // Verifica que datos internos sensibles del conductor no se fugan
    expect((resultado[0] as unknown as { subidoPor?: string }).subidoPor).toBeUndefined();
    expect((resultado[0] as unknown as { archivoPath?: string }).archivoPath).toBeUndefined();
  });
});
