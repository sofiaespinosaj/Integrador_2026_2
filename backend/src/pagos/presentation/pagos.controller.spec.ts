import { describe, expect, it, vi } from 'vitest';
import { PagosController } from './pagos.controller.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('PagosController', () => {
  const mockMegapagosClient = {
    obtenerBancosPSE: vi.fn().mockResolvedValue([{ bankCode: '1007', bankName: 'Bancolombia' }]),
  };

  const mockVerificarPagoUseCase = {
    execute: vi.fn().mockResolvedValue({
      servicioId: 'srv-123',
      estadoPago: 'pagado',
      metodoPago: 'pse',
      monto: 50000,
    }),
  };

  const mockReintentarPagoUseCase = {
    execute: vi.fn().mockResolvedValue({
      servicioId: 'srv-123',
      estadoPago: 'pendiente',
      metodoPago: 'pse',
      monto: 50000,
      pseURL: 'https://registro.pse.com.co/test',
      transactionId: 'TX-123',
    }),
  };

  const controller = new PagosController(
    mockMegapagosClient as any,
    mockVerificarPagoUseCase as any,
    mockReintentarPagoUseCase as any,
  );

  const mockUser: AuthUser = {
    id: 'user-1',
    email: 'test@correo.com',
    role: 'cliente',
  };

  it('obtiene bancos PSE delegando al cliente', async () => {
    const res = await controller.obtenerBancosPSE();
    expect(res).toEqual([{ bankCode: '1007', bankName: 'Bancolombia' }]);
  });

  it('retorna HTML con redirección al deep link lavavirtual://pago-completado', () => {
    const html = controller.retornoMegapagos('srv-123', 'REQ-456', '1');
    expect(html).toContain('lavavirtual://pago-completado?servicioId=srv-123&idRequest=REQ-456&status=1');
    expect(html).toContain('window.location.href = "lavavirtual://pago-completado');
    expect(html).toContain('<meta http-equiv="refresh"');
  });

  it('retorna HTML con redirección cuando el idRequest viene por path', () => {
    const html = controller.retornoMegapagosConPath('REQ-456', 'srv-123', '1');
    expect(html).toContain('lavavirtual://pago-completado?servicioId=srv-123&idRequest=REQ-456&status=1');
  });

  it('consulta estado del pago delegando al caso de uso', async () => {
    const res = await controller.consultarEstadoPago(mockUser, 'srv-123');
    expect(res.estadoPago).toBe('pagado');
    expect(mockVerificarPagoUseCase.execute).toHaveBeenCalledWith('user-1', 'srv-123', 'cliente');
  });

  it('reintenta el pago delegando al caso de uso', async () => {
    const res = await controller.reintentarPago(mockUser, 'srv-123', {
      metodoPago: 'pse',
      bancoCodigo: '1007',
    });
    expect(res.pseURL).toBe('https://registro.pse.com.co/test');
    expect(mockReintentarPagoUseCase.execute).toHaveBeenCalledWith(
      'user-1',
      'srv-123',
      {
        metodoPago: 'pse',
        bancoCodigo: '1007',
      },
      'cliente',
    );
  });
});
