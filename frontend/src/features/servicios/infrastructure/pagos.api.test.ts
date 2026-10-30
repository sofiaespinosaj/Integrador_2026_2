import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { consultarEstadoPago, crearServicioConPago, getBancosPSE, reintentarPago } from './pagos.api';
import type { CrearServicioConPagoReq } from '../domain/pagos';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const REQ: CrearServicioConPagoReq = {
  id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
  tipoLavadoId: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca',
  vehiculoId: '11111111-1111-4111-8111-111111111111',
  direccion: 'Cra 23 # 45-12',
  latitud: 5.0703,
  longitud: -75.5138,
  fechaHoraRecogida: '2026-10-30T14:00:00.000Z',
  pago: { metodoPago: 'breb' },
};

describe('pagos.api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getBancosPSE consulta GET /pagos/megapagos/bancos', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ bankCode: '1007', bankName: 'BANCOLOMBIA' }] });
    expect(await getBancosPSE()).toEqual([{ bankCode: '1007', bankName: 'BANCOLOMBIA' }]);
    expect(api.get).toHaveBeenCalledWith('/pagos/megapagos/bancos');
  });

  it('crearServicioConPago envía la solicitud de HU06 más `pago`, y nada que se cuele (precio, urlRetorno…)', async () => {
    const respuesta = { servicio: { id: REQ.id }, creado: true, pago: { estado: 'pendiente', metodo: 'breb', transactionId: '1' } };
    vi.mocked(api.post).mockResolvedValueOnce({ data: respuesta });
    const conExtras = { ...REQ, precio: 1, urlRetorno: 'https://otro.sitio' } as CrearServicioConPagoReq;

    expect(await crearServicioConPago(conExtras)).toEqual(respuesta);
    expect(api.post).toHaveBeenCalledWith('/servicios/con-pago', REQ);
  });

  it('crearServicioConPago incluye lavaderoId e indicaciones solo si vienen', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} });
    await crearServicioConPago({ ...REQ, lavaderoId: 'lav-1', indicacionesAcceso: 'Portería' });
    const [, cuerpo] = vi.mocked(api.post).mock.calls[0] as [string, Record<string, unknown>];
    expect(cuerpo).toEqual(expect.objectContaining({ lavaderoId: 'lav-1', indicacionesAcceso: 'Portería' }));
  });

  it('consultarEstadoPago codifica el id en la URL', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { estadoPago: 'pagado' } });
    await consultarEstadoPago('id/raro');
    expect(api.get).toHaveBeenCalledWith('/pagos/servicio/id%2Fraro/estado');
  });

  it('reintentarPago envía los datos del pago a POST /pagos/servicio/:id/reintentar', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { estadoPago: 'pendiente' } });
    await reintentarPago(REQ.id, { metodoPago: 'pse', bancoCodigo: '1007' });
    expect(api.post).toHaveBeenCalledWith(`/pagos/servicio/${REQ.id}/reintentar`, { metodoPago: 'pse', bancoCodigo: '1007' });
  });
});
