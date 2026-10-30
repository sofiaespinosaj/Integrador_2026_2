import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PagosRepositorio, ServicioParaPago } from '../domain/pago.js';
import type { SincronizarPagoService } from './sincronizar-pago.service.js';
import { VerificarPagoUseCase } from './verificar-pago.use-case.js';

const SERVICIO: ServicioParaPago = {
  id: 'svc-1',
  clienteUserId: 'user-1',
  precio: 45000,
  estado: 'solicitado',
  estadoPago: 'pendiente',
  direccion: 'Calle 1',
  tipoLavadoNombre: 'General',
};

function crear(servicio: ServicioParaPago | null = SERVICIO) {
  const repo = { buscarServicio: vi.fn().mockResolvedValue(servicio) } as unknown as PagosRepositorio;
  const sincronizar = {
    sincronizarServicio: vi.fn().mockResolvedValue({
      id: 'pago-1',
      servicioId: 'svc-1',
      monto: 45000,
      estado: 'pagado',
      metodoPago: 'breb',
      transaccionId: '17288',
    }),
  } as unknown as SincronizarPagoService;
  return { useCase: new VerificarPagoUseCase(repo, sincronizar), sincronizar };
}

describe('VerificarPagoUseCase', () => {
  it('sincroniza con Megapagos y devuelve el estado, el método y el id de transacción', async () => {
    const { useCase, sincronizar } = crear();
    expect(await useCase.execute('user-1', 'svc-1', 'cliente')).toEqual({
      servicioId: 'svc-1',
      estadoPago: 'pagado',
      metodoPago: 'breb',
      monto: 45000,
      transaccionId: '17288',
    });
    expect(sincronizar.sincronizarServicio).toHaveBeenCalledWith('svc-1');
  });

  it('sin pago iniciado devuelve el estado del servicio y su precio', async () => {
    const { useCase, sincronizar } = crear();
    vi.mocked(sincronizar.sincronizarServicio).mockResolvedValue(null);
    expect(await useCase.execute('user-1', 'svc-1')).toEqual({
      servicioId: 'svc-1',
      estadoPago: 'pendiente',
      metodoPago: null,
      monto: 45000,
    });
  });

  it('404 si el servicio no existe; 403 si es de otro cliente (sin consultar la pasarela)', async () => {
    await expect(crear(null).useCase.execute('user-1', 'svc-1')).rejects.toThrow(NotFoundException);
    const ajeno = crear();
    await expect(ajeno.useCase.execute('otro', 'svc-1', 'cliente')).rejects.toThrow(ForbiddenException);
    expect(ajeno.sincronizar.sincronizarServicio).not.toHaveBeenCalled();
  });

  it('un servicio sin dueño conocido solo lo consulta el admin', async () => {
    const huerfano = crear({ ...SERVICIO, clienteUserId: null });
    await expect(huerfano.useCase.execute('user-1', 'svc-1', 'cliente')).rejects.toThrow(ForbiddenException);
    await expect(huerfano.useCase.execute('admin-1', 'svc-1', 'admin')).resolves.toBeDefined();
  });
});
