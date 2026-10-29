import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import {
  consultarEstadoPago,
  crearServicioConPago,
  getBancosPSE,
} from './pagos.api';
import type {
  BancoPSE,
  CrearServicioConPagoReq,
  ResultadoConsultaPago,
  ResultadoCrearServicioConPago,
} from '../domain/pagos';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('pagos.api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getBancosPSE', () => {
    it('consulta GET /pagos/megapagos/bancos y retorna lista de entidades', async () => {
      const mockBancos: BancoPSE[] = [
        { bankCode: '1077', bankName: 'BANCO COLPATRIA' },
        { bankCode: '1001', bankName: 'BANCO DE BOGOTA' },
      ];
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockBancos });

      const resultado = await getBancosPSE();

      expect(api.get).toHaveBeenCalledWith('/pagos/megapagos/bancos');
      expect(resultado).toEqual(mockBancos);
    });
  });

  describe('crearServicioConPago', () => {
    const req: CrearServicioConPagoReq = {
      id: 'd9b7f8c0-1111-4444-8888-abcdef123456',
      tipoLavadoId: 't1',
      vehiculoId: 'v1',
      direccion: 'Calle 100 # 15-20',
      latitud: 4.685,
      longitud: -74.055,
      fechaHoraRecogida: '2026-10-29T10:00:00.000Z',
      metodoPago: 'pse',
      bancoCodigo: '1077',
      urlRetorno: 'lavavirtual://pago-completado',
    };

    it('envía POST /servicios/con-pago con el payload estructurado', async () => {
      const mockRespuesta: ResultadoCrearServicioConPago = {
        creado: true,
        servicio: {
          id: req.id,
          estado: 'solicitado',
          estadoPago: 'pendiente',
          tipoLavado: { id: 't1', nombre: 'Lavado Premium' },
          precio: 55000,
          vehiculoId: 'v1',
          direccion: req.direccion,
          latitud: req.latitud,
          longitud: req.longitud,
          fechaHoraRecogida: req.fechaHoraRecogida,
          indicacionesAcceso: null,
          creadoAt: '2026-10-28T16:00:00.000Z',
        },
        pago: {
          estado: 'pendiente',
          metodo: 'pse',
          pseURL: 'https://registro.pse.com.co/iniciar?token=abc',
          transactionId: 'TX-998877',
        },
      };

      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockRespuesta });

      const res = await crearServicioConPago(req);

      expect(api.post).toHaveBeenCalledWith('/servicios/con-pago', expect.objectContaining({
        id: req.id,
        metodoPago: 'pse',
        bancoCodigo: '1077',
        urlRetorno: 'lavavirtual://pago-completado',
      }));
      expect(res).toEqual(mockRespuesta);
    });
  });

  describe('consultarEstadoPago', () => {
    it('consulta GET /pagos/servicio/:id/estado y codifica el id', async () => {
      const mockEstado: ResultadoConsultaPago = {
        servicioId: 'srv-123',
        estadoPago: 'pagado',
        metodoPago: 'pse',
        monto: 55000,
        transaccionId: 'TX-998877',
      };
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockEstado });

      const res = await consultarEstadoPago('srv-123');

      expect(api.get).toHaveBeenCalledWith('/pagos/servicio/srv-123/estado');
      expect(res).toEqual(mockEstado);
    });
  });

  describe('reintentarPago', () => {
    it('llama a POST /pagos/servicio/:id/reintentar con el cuerpo correspondiente', async () => {
      const mockRes = {
        servicioId: 'srv-123',
        estadoPago: 'pendiente',
        metodoPago: 'pse',
        monto: 55000,
        pseURL: 'https://registro.pse.com.co/test',
        transactionId: 'TX-RETRY',
      };
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockRes });

      const { reintentarPago } = await import('./pagos.api');
      const res = await reintentarPago('srv-123', {
        metodoPago: 'pse',
        bancoCodigo: '1007',
      });

      expect(api.post).toHaveBeenCalledWith('/pagos/servicio/srv-123/reintentar', {
        metodoPago: 'pse',
        bancoCodigo: '1007',
      });
      expect(res).toEqual(mockRes);
    });
  });

  describe('validarDatosPagadorPSE', () => {
    it('rechaza si falta el banco o es 0', async () => {
      const { validarDatosPagadorPSE } = await import('../domain/pagos');
      expect(validarDatosPagadorPSE({ bank: '' }).valido).toBe(false);
      expect(validarDatosPagadorPSE({ bank: '0' }).valido).toBe(false);
    });

    it('rechaza nombres inválidos o con números', async () => {
      const { validarDatosPagadorPSE } = await import('../domain/pagos');
      expect(validarDatosPagadorPSE({ bank: '1007', fullname: 'Juan123' }).valido).toBe(false);
      expect(validarDatosPagadorPSE({ bank: '1007', fullname: '' }).valido).toBe(false);
    });

    it('rechaza correos inválidos', async () => {
      const { validarDatosPagadorPSE } = await import('../domain/pagos');
      expect(validarDatosPagadorPSE({ bank: '1007', fullname: 'Juan Perez', email: 'correo-invalido' }).valido).toBe(false);
    });

    it('rechaza teléfonos que no tengan exactamente 10 dígitos', async () => {
      const { validarDatosPagadorPSE } = await import('../domain/pagos');
      expect(validarDatosPagadorPSE({
        bank: '1007',
        fullname: 'Juan Perez',
        email: 'juan@correo.com',
        documentNumber: '1020304050',
        phone: '12345',
      }).valido).toBe(false);
    });

    it('valida exitosamente cuando todos los campos requeridos cumplen el formato', async () => {
      const { validarDatosPagadorPSE } = await import('../domain/pagos');
      const resultado = validarDatosPagadorPSE({
        bank: '1007',
        fullname: 'Juan Pérez Gómez',
        email: 'juan.perez@correo.com',
        documentNumber: '1020304050',
        phone: '3001234567',
        address: 'Calle 10 # 20-30',
        personType: 'person',
        documentType: 'CedulaDeCiudadania',
      });
      expect(resultado.valido).toBe(true);
      expect(resultado.error).toBeUndefined();
    });
  });
});
