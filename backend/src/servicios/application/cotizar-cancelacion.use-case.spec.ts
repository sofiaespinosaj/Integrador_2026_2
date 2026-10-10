import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { CotizacionCancelacion } from '../domain/cancelacion.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';
import type { CancelacionRepositorio } from './cancelacion.repositorio.js';
import { CotizarCancelacionUseCase } from './cotizar-cancelacion.use-case.js';

const COTIZACION: CotizacionCancelacion = {
  estadoPermiteCancelar: true,
  aplicaCobro: true,
  monto: null,
  minutosRestantes: 95,
  horaVencida: false,
  limiteSinCobro: '2026-10-12T19:45:00.000Z',
  conductorAsignado: true,
  ahora: '2026-10-12T21:10:00.000Z',
};

function preparar() {
  const servicios = {
    // Por defecto: identidad SIN verificar (cotizar, como cancelar, no la exige).
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: false }),
  };
  const cancelacion = { cotizar: vi.fn().mockResolvedValue(COTIZACION), cancelar: vi.fn() };
  const useCase = new CotizarCancelacionUseCase(
    servicios as unknown as ServiciosRepositorio,
    cancelacion as unknown as CancelacionRepositorio,
  );
  return { servicios, cancelacion, useCase };
}

describe('CotizarCancelacionUseCase', () => {
  it('sin perfil de cliente → 403 y no consulta la base', async () => {
    const { servicios, cancelacion, useCase } = preparar();
    servicios.buscarClientePorUsuario.mockResolvedValue(null);
    await expect(useCase.execute('u-1', 's-1')).rejects.toThrow(new ForbiddenException(MSG_SIN_PERFIL));
    expect(cancelacion.cotizar).not.toHaveBeenCalled();
  });

  it('con la identidad sin verificar sí cotiza (una persona siempre debe poder cancelar lo suyo)', async () => {
    const { useCase } = preparar();
    expect(await useCase.execute('u-1', 's-1')).toEqual(COTIZACION);
  });

  it('pide la cotización del usuario de la sesión y del servicio de la ruta', async () => {
    const { cancelacion, useCase } = preparar();
    await useCase.execute('u-42', 's-7');
    expect(cancelacion.cotizar).toHaveBeenCalledWith('u-42', 's-7');
    expect(cancelacion.cotizar).toHaveBeenCalledTimes(1);
  });

  it('un servicio ajeno o inexistente da 404 «Servicio no encontrado» (el mismo para los dos)', async () => {
    const { cancelacion, useCase } = preparar();
    cancelacion.cotizar.mockRejectedValue(new NotFoundException(MSG_NO_ENCONTRADO));
    const e = await useCase.execute('u-1', 'de-otro').then(
      () => null,
      (x: Error) => x,
    );
    expect(e).toBeInstanceOf(NotFoundException);
    expect(e!.message).toBe('Servicio no encontrado');
  });

  it('conserva el monto nulo (nunca lo convierte en 0)', async () => {
    const { useCase } = preparar();
    expect((await useCase.execute('u-1', 's-1')).monto).toBeNull();
  });

  it('no escribe nada: solo llama a cotizar, nunca a cancelar', async () => {
    const { cancelacion, useCase } = preparar();
    await useCase.execute('u-1', 's-1');
    expect(cancelacion.cancelar).not.toHaveBeenCalled();
  });
});
