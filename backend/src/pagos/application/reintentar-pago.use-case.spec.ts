import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PagosRepositorio, ServicioParaPago } from '../domain/pago.js';
import type { IniciarPagoService } from './iniciar-pago.service.js';
import { ReintentarPagoUseCase } from './reintentar-pago.use-case.js';

const SERVICIO: ServicioParaPago = {
  id: 'svc-1',
  clienteUserId: 'user-1',
  precio: 45000,
  estado: 'solicitado',
  estadoPago: 'fallido',
  direccion: 'Calle 1 # 2-3',
  tipoLavadoNombre: 'General',
};
const PAGADOR = { metodo: 'breb' as const, nombre: 'Ana Prueba', email: 'ana@correo.test' };

function crear(servicio: ServicioParaPago | null = SERVICIO) {
  const repo = { buscarServicio: vi.fn().mockResolvedValue(servicio) } as unknown as PagosRepositorio;
  const iniciar = {
    prepararPagador: vi.fn().mockResolvedValue(PAGADOR),
    iniciar: vi.fn().mockResolvedValue({
      estado: 'pendiente',
      metodo: 'breb',
      key: '@LLAVE',
      base64Qr: 'qr',
      expirationDate: '2026-10-29T10:15:00.000Z',
      transactionId: '17289',
    }),
  } as unknown as IniciarPagoService;
  return { useCase: new ReintentarPagoUseCase(repo, iniciar), iniciar };
}

describe('ReintentarPagoUseCase', () => {
  it('inicia un intento nuevo con los datos del dueño del servicio y devuelve lo que la app necesita', async () => {
    const { useCase, iniciar } = crear();
    const res = await useCase.execute('user-1', 'svc-1', { metodoPago: 'breb' }, 'cliente');
    expect(iniciar.prepararPagador).toHaveBeenCalledWith('user-1', { metodoPago: 'breb' }, 'Calle 1 # 2-3');
    expect(iniciar.iniciar).toHaveBeenCalledWith(SERVICIO, PAGADOR);
    expect(res).toEqual({
      servicioId: 'svc-1',
      estadoPago: 'pendiente',
      metodoPago: 'breb',
      monto: 45000,
      transactionId: '17289',
      key: '@LLAVE',
      base64Qr: 'qr',
      expirationDate: '2026-10-29T10:15:00.000Z',
    });
  });

  it('cuando reintenta un admin, los datos que falten salen del perfil del cliente dueño', async () => {
    const { useCase, iniciar } = crear();
    await useCase.execute('admin-1', 'svc-1', { metodoPago: 'breb' }, 'admin');
    expect(iniciar.prepararPagador).toHaveBeenCalledWith('user-1', expect.anything(), expect.anything());
  });

  it('404 inexistente · 403 ajeno · 409 ya pagado · 409 cancelado, sin tocar la pasarela', async () => {
    await expect(crear(null).useCase.execute('user-1', 'svc-1', { metodoPago: 'pse' })).rejects.toThrow(NotFoundException);

    const ajeno = crear();
    await expect(ajeno.useCase.execute('otro', 'svc-1', { metodoPago: 'pse' }, 'cliente')).rejects.toThrow(ForbiddenException);

    const pagado = crear({ ...SERVICIO, estadoPago: 'pagado' });
    await expect(pagado.useCase.execute('user-1', 'svc-1', { metodoPago: 'pse' })).rejects.toThrow('ya se encuentra pagado');

    const cancelado = crear({ ...SERVICIO, estado: 'cancelado' });
    await expect(cancelado.useCase.execute('user-1', 'svc-1', { metodoPago: 'pse' })).rejects.toThrow(ConflictException);

    for (const caso of [ajeno, pagado, cancelado]) expect(caso.iniciar.iniciar).not.toHaveBeenCalled();
  });

  it('propaga el 400 de datos faltantes del pagador', async () => {
    const { useCase, iniciar } = crear();
    vi.mocked(iniciar.prepararPagador).mockRejectedValue(new BadRequestException('Para pagar con PSE completa: x'));
    await expect(useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1' })).rejects.toThrow(BadRequestException);
    expect(iniciar.iniciar).not.toHaveBeenCalled();
  });
});
