import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { Reloj } from '../domain/reloj.js';
import { ObtenerTrazabilidadClienteUseCase } from './obtener-trazabilidad-cliente.use-case.js';
import type { TrazabilidadRepositorio } from './trazabilidad.repositorio.js';

const AHORA = new Date('2026-10-07T20:15:00.000Z');

function armar(cliente: { id: string; identidadVerificada: boolean } | null, traza: unknown) {
  const servicios = { buscarClientePorUsuario: vi.fn().mockResolvedValue(cliente) };
  const trazabilidad = { leerDelCliente: vi.fn().mockResolvedValue(traza) };
  const reloj = { ahora: () => AHORA };
  const useCase = new ObtenerTrazabilidadClienteUseCase(
    servicios as unknown as ServiciosRepositorio,
    trazabilidad as unknown as TrazabilidadRepositorio,
    reloj as unknown as Reloj,
  );
  return { useCase, servicios, trazabilidad };
}

describe('ObtenerTrazabilidadClienteUseCase', () => {
  it('lee con el id del CLIENTE (propiedad) y devuelve el DTO con la hora del servidor', async () => {
    const { useCase, trazabilidad } = armar(
      { id: 'cli-1', identidadVerificada: true },
      { estado: 'solicitado', eventos: [{ id: '1', estado: 'solicitado', createdAt: '2026-10-07T14:00:00.000Z' }] },
    );
    const dto = await useCase.execute('user-1', 'srv-1');
    expect(trazabilidad.leerDelCliente).toHaveBeenCalledWith('srv-1', 'cli-1');
    expect(dto).toEqual({
      servicioId: 'srv-1',
      estado: 'solicitado',
      generadoAt: AHORA.toISOString(),
      eventos: [{ estado: 'solicitado', fechaHora: '2026-10-07T14:00:00.000Z' }],
    });
  });

  it('un servicio ajeno o inexistente → 404 (nunca 403)', async () => {
    const { useCase } = armar({ id: 'cli-1', identidadVerificada: true }, null);
    await expect(useCase.execute('user-1', 'srv-x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin perfil de cliente → 403 y no se consulta el servicio', async () => {
    const { useCase, trazabilidad } = armar(null, null);
    await expect(useCase.execute('user-9', 'srv-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(trazabilidad.leerDelCliente).not.toHaveBeenCalled();
  });

  it('no exige identidad verificada (como el detalle)', async () => {
    const { useCase } = armar({ id: 'cli-3', identidadVerificada: false }, { estado: 'solicitado', eventos: [] });
    await expect(useCase.execute('user-3', 'srv-1')).resolves.toMatchObject({ eventos: [] });
  });
});
