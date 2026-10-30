import type { IntentoPago, Pago, PagosRepositorio } from '../domain/pago.js';
import type { MegapagosClient } from '../infrastructure/megapagos.client.js';
import { SincronizarPagoService, VIGENCIA_MAXIMA_INTENTO_MS } from './sincronizar-pago.service.js';

const AHORA = Date.parse('2026-10-29T12:00:00.000Z');

function intento(id: string, transaccionId: string, creadoAt = '2026-10-29T11:50:00.000Z'): IntentoPago {
  return { id, pagoId: 'pago-1', servicioId: 'svc-1', metodoPago: 'pse', idRequest: null, transaccionId, estado: 'pendiente', creadoAt };
}

const PENDIENTE: Pago = { id: 'pago-1', servicioId: 'svc-1', monto: 45000, estado: 'pendiente', metodoPago: 'pse', transaccionId: 'B' };

function crear() {
  const repo = {
    buscarPagoDeServicio: vi.fn().mockResolvedValue(PENDIENTE),
    listarIntentosPendientes: vi.fn().mockResolvedValue([]),
    sincronizarIntento: vi.fn().mockResolvedValue('pagado'),
  } as unknown as PagosRepositorio;
  const megapagos = {
    consultarEstadoTransaccion: vi.fn().mockResolvedValue({ estado: 'pendiente' }),
  } as unknown as MegapagosClient;
  return { servicio: new SincronizarPagoService(repo, megapagos), repo, megapagos };
}

describe('SincronizarPagoService.sincronizarIntentos', () => {
  it('aplica en la base el estado que confirma Megapagos, con el código como evidencia', async () => {
    const { servicio, repo, megapagos } = crear();
    vi.mocked(megapagos.consultarEstadoTransaccion).mockResolvedValue({ estado: 'pagado', codigoMegapagos: 1 });
    await servicio.sincronizarIntentos([intento('i1', '17288')], AHORA);
    expect(megapagos.consultarEstadoTransaccion).toHaveBeenCalledWith('17288');
    expect(repo.sincronizarIntento).toHaveBeenCalledWith('i1', 'pagado', {
      codigo: 1,
      mensaje: null,
      verificadoEn: '2026-10-29T12:00:00.000Z',
    });
  });

  it('pendiente y reciente: no escribe nada', async () => {
    const { servicio, repo } = crear();
    await servicio.sincronizarIntentos([intento('i1', '1')], AHORA);
    expect(repo.sincronizarIntento).not.toHaveBeenCalled();
  });

  it('pendiente y vencido (más de 24 h): lo marca fallido con motivo «vencido»', async () => {
    const { servicio, repo } = crear();
    const viejo = new Date(AHORA - VIGENCIA_MAXIMA_INTENTO_MS - 1).toISOString();
    await servicio.sincronizarIntentos([intento('i1', '1', viejo)], AHORA);
    expect(repo.sincronizarIntento).toHaveBeenCalledWith('i1', 'fallido', expect.objectContaining({ motivo: 'vencido' }));
  });

  it('el error de un intento no detiene a los demás', async () => {
    const { servicio, repo, megapagos } = crear();
    vi.mocked(megapagos.consultarEstadoTransaccion)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ estado: 'fallido', codigoMegapagos: 9 });
    await servicio.sincronizarIntentos([intento('i1', '1'), intento('i2', '2')], AHORA);
    expect(repo.sincronizarIntento).toHaveBeenCalledTimes(1);
    expect(repo.sincronizarIntento).toHaveBeenCalledWith('i2', 'fallido', expect.anything());
  });
});

describe('SincronizarPagoService.sincronizarServicio', () => {
  it('consulta TODOS los intentos pendientes: un pago hecho en una transacción anterior también se detecta', async () => {
    const { servicio, repo, megapagos } = crear();
    vi.mocked(repo.listarIntentosPendientes).mockResolvedValue([intento('nuevo', 'B'), intento('viejo', 'A')]);
    vi.mocked(megapagos.consultarEstadoTransaccion).mockImplementation(async (tx) =>
      tx === 'A' ? { estado: 'pagado', codigoMegapagos: 1 } : { estado: 'pendiente' },
    );
    vi.mocked(repo.buscarPagoDeServicio)
      .mockResolvedValueOnce(PENDIENTE)
      .mockResolvedValueOnce({ ...PENDIENTE, estado: 'pagado', transaccionId: 'A' });

    const pago = await servicio.sincronizarServicio('svc-1');
    expect(megapagos.consultarEstadoTransaccion).toHaveBeenCalledTimes(2);
    expect(repo.sincronizarIntento).toHaveBeenCalledWith('viejo', 'pagado', expect.anything());
    expect(pago).toEqual(expect.objectContaining({ estado: 'pagado', transaccionId: 'A' }));
  });

  it('sin pago o con el pago ya cerrado no consulta la pasarela', async () => {
    const { servicio, repo, megapagos } = crear();
    vi.mocked(repo.buscarPagoDeServicio).mockResolvedValueOnce(null);
    expect(await servicio.sincronizarServicio('svc-1')).toBeNull();

    vi.mocked(repo.buscarPagoDeServicio).mockResolvedValueOnce({ ...PENDIENTE, estado: 'pagado' });
    expect((await servicio.sincronizarServicio('svc-1'))?.estado).toBe('pagado');
    expect(megapagos.consultarEstadoTransaccion).not.toHaveBeenCalled();
    expect(repo.listarIntentosPendientes).not.toHaveBeenCalled();
  });
});
