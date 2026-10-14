import { NotFoundException } from '@nestjs/common';
import type { Reloj } from '../domain/reloj.js';
import { ObtenerTrazabilidadAdminUseCase } from './obtener-trazabilidad-admin.use-case.js';
import type { TrazabilidadRepositorio } from './trazabilidad.repositorio.js';

const AHORA = new Date('2026-10-07T20:15:00.000Z');

function armar(traza: unknown) {
  const trazabilidad = { leerParaAdmin: vi.fn().mockResolvedValue(traza) };
  const useCase = new ObtenerTrazabilidadAdminUseCase(
    trazabilidad as unknown as TrazabilidadRepositorio,
    { ahora: () => AHORA } as unknown as Reloj,
  );
  return { useCase, trazabilidad };
}

describe('ObtenerTrazabilidadAdminUseCase', () => {
  it('devuelve el DTO del administrador con la hora del servidor', async () => {
    const { useCase, trazabilidad } = armar({
      estado: 'conductor_asignado',
      eventos: [{ id: '1', estado: 'conductor_asignado', createdAt: '2026-10-07T14:00:00.000Z', actor: 'u1', rol: 'admin', motivo: null }],
    });
    const dto = await useCase.execute('srv-1');
    expect(trazabilidad.leerParaAdmin).toHaveBeenCalledWith('srv-1');
    expect(dto).toEqual({
      servicioId: 'srv-1',
      estado: 'conductor_asignado',
      generadoAt: AHORA.toISOString(),
      eventos: [{ estado: 'conductor_asignado', fechaHora: '2026-10-07T14:00:00.000Z', actor: { id: 'u1', rol: 'admin' }, motivo: null }],
    });
  });

  it('un servicio que no existe → 404', async () => {
    const { useCase } = armar(null);
    await expect(useCase.execute('srv-x')).rejects.toBeInstanceOf(NotFoundException);
  });
});
