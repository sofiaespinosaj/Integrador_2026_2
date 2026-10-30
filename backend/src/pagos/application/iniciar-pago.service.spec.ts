import { BadRequestException, ConflictException, InternalServerErrorException, ServiceUnavailableException } from '@nestjs/common';
import { PagoYaCerradoError, type DatosPagadorRegistrados, type PagosRepositorio, type Pago } from '../domain/pago.js';
import type { MegapagosClient } from '../infrastructure/megapagos.client.js';
import {
  IniciarPagoService,
  MSG_PASARELA_NO_DISPONIBLE,
  referenciaDeServicio,
  resolverPagador,
  type PagadorBreb,
  type PagadorPSE,
} from './iniciar-pago.service.js';
import type { SincronizarPagoService } from './sincronizar-pago.service.js';

const SIN_DATOS: DatosPagadorRegistrados = { nombre: null, apellido: null, cedula: null, telefono: null, email: null };
const PERFIL: DatosPagadorRegistrados = {
  nombre: 'Ana',
  apellido: 'Prueba',
  cedula: '1000000000',
  telefono: '+57 300 000 0000',
  email: 'ana@correo.test',
};
const SERVICIO = { id: '11111111-1111-4111-8111-111111111111', precio: 45000, tipoLavadoNombre: 'Lavado General' };

describe('resolverPagador', () => {
  it('PSE: toma lo que falte del perfil y deja el celular en 10 dígitos', () => {
    const pagador = resolverPagador({ metodoPago: 'pse', bancoCodigo: '1007' }, PERFIL, 'Calle 1 # 2-3') as PagadorPSE;
    expect(pagador).toEqual({
      metodo: 'pse',
      bancoCodigo: '1007',
      documentType: 'CedulaDeCiudadania',
      personType: 'person',
      numeroDocumento: '1000000000',
      fullname: 'Ana Prueba',
      email: 'ana@correo.test',
      telefono: '3000000000',
      address: 'Calle 1 # 2-3',
    });
  });

  it('PSE: lo que manda la app manda sobre el perfil; NIT implica persona jurídica', () => {
    const pagador = resolverPagador(
      { metodoPago: 'pse', bancoCodigo: '1007', documentType: 'NIT', numeroDocumento: '900123456', fullname: 'Empresa' },
      PERFIL,
      'Calle 1',
    ) as PagadorPSE;
    expect(pagador.personType).toBe('company');
    expect(pagador.numeroDocumento).toBe('900123456');
    expect(pagador.fullname).toBe('Empresa');
  });

  it('PSE: si falta un dato y el perfil no lo tiene, responde 400 diciendo qué falta (no inventa nada)', () => {
    expect(() => resolverPagador({ metodoPago: 'pse', bancoCodigo: '1007' }, SIN_DATOS, 'Calle 1')).toThrow(
      'Para pagar con PSE completa: nombre del titular, número de documento, correo electrónico, celular de 10 dígitos',
    );
  });

  it('PSE sin banco → 400', () => {
    expect(() => resolverPagador({ metodoPago: 'pse' }, PERFIL, 'Calle 1')).toThrow(BadRequestException);
  });

  it('PSE: un teléfono de menos de 10 dígitos cuenta como faltante', () => {
    expect(() =>
      resolverPagador({ metodoPago: 'pse', bancoCodigo: '1', telefono: '12345' }, { ...PERFIL, telefono: null }, 'Calle 1'),
    ).toThrow(/celular de 10 dígitos/);
  });

  it('Bre-B: solo exige nombre y correo', () => {
    expect(resolverPagador({ metodoPago: 'breb' }, PERFIL, '')).toEqual({
      metodo: 'breb',
      nombre: 'Ana Prueba',
      email: 'ana@correo.test',
    });
    expect(() => resolverPagador({ metodoPago: 'breb' }, SIN_DATOS, '')).toThrow(/Bre-B completa: nombre del titular, correo/);
  });
});

describe('referenciaDeServicio', () => {
  it('LAVA- y los 10 primeros caracteres del id sin guiones, en mayúscula', () => {
    expect(referenciaDeServicio('abcdef12-3456-4789-8abc-def012345678')).toBe('LAVA-ABCDEF1234');
  });
});

describe('IniciarPagoService', () => {
  const PSE: PagadorPSE = resolverPagador({ metodoPago: 'pse', bancoCodigo: '1007' }, PERFIL, 'Calle 1') as PagadorPSE;
  const BREB: PagadorBreb = { metodo: 'breb', nombre: 'Ana Prueba', email: 'ana@correo.test' };

  function crear(pagoActual: Pago | null = null) {
    const repo = {
      buscarDatosPagador: vi.fn().mockResolvedValue(PERFIL),
      registrarIntento: vi.fn().mockResolvedValue('intento-1'),
      listarIntentosPendientes: vi.fn().mockResolvedValue([]),
    } as unknown as PagosRepositorio;
    const megapagos = {
      crearTransaccionPSE: vi.fn().mockResolvedValue({ pseURL: 'https://pse.test/pagar', transactionId: '17288' }),
      crearTransaccionBreb: vi.fn().mockResolvedValue({
        key: '@LLAVE',
        base64Qr: 'qr',
        expirationDate: '2026-10-29T10:15:00.000Z',
        transactionId: '17289',
      }),
    } as unknown as MegapagosClient;
    const sincronizar = { sincronizarServicio: vi.fn().mockResolvedValue(pagoActual) } as unknown as SincronizarPagoService;
    return { servicio: new IniciarPagoService(repo, megapagos, sincronizar), repo, megapagos, sincronizar };
  }

  it('prepararPagador lee el perfil del dueño y rechaza PSE sin banco antes de consultar nada', async () => {
    const { servicio, repo } = crear();
    await expect(servicio.prepararPagador('user-1', { metodoPago: 'pse' }, 'Calle 1')).rejects.toThrow(BadRequestException);
    expect(repo.buscarDatosPagador).not.toHaveBeenCalled();

    const pagador = await servicio.prepararPagador('user-1', { metodoPago: 'breb' }, 'Calle 1');
    expect(repo.buscarDatosPagador).toHaveBeenCalledWith('user-1');
    expect(pagador.metodo).toBe('breb');
  });

  it('PSE: crea la transacción con un idRequest propio y la registra como intento nuevo', async () => {
    const { servicio, repo, megapagos } = crear();
    const detalle = await servicio.iniciar(SERVICIO, PSE);

    expect(detalle).toEqual({ estado: 'pendiente', metodo: 'pse', pseURL: 'https://pse.test/pagar', transactionId: '17288' });
    const solicitud = vi.mocked(megapagos.crearTransaccionPSE).mock.calls[0][0];
    expect(solicitud.idRequest).toMatch(/^[A-F0-9]{18}$/);
    expect(solicitud.email).toBe('ana@correo.test');
    expect(solicitud.descripcion).toBe('Pago lavado: Lavado General - LAVA-1111111111');
    expect(repo.registrarIntento).toHaveBeenCalledWith(
      expect.objectContaining({
        servicioId: SERVICIO.id,
        monto: 45000,
        metodoPago: 'pse',
        idRequest: solicitud.idRequest,
        transaccionId: '17288',
        payload: { pseURL: 'https://pse.test/pagar' },
        expiraEn: null,
      }),
    );
  });

  it('Bre-B: usa un UUID como Idempotency-Key, guarda la vigencia y guarda el QR en el payload', async () => {
    const { servicio, repo, megapagos } = crear();
    const detalle = await servicio.iniciar(SERVICIO, BREB);

    expect(detalle.key).toBe('@LLAVE');
    expect(detalle.base64Qr).toBe('qr');
    const { idempotencyKey } = vi.mocked(megapagos.crearTransaccionBreb).mock.calls[0][0];
    expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    const registro = vi.mocked(repo.registrarIntento).mock.calls[0][0];
    expect(registro.idempotencyKey).toBe(idempotencyKey);
    expect(registro.expiraEn).toBe('2026-10-29T10:15:00.000Z');
    expect(registro.payload).toEqual({ key: '@LLAVE', base64Qr: 'qr', expirationDate: '2026-10-29T10:15:00.000Z' });
  });

  it('si un intento anterior ya quedó pagado, no crea otra transacción', async () => {
    const pagado: Pago = { id: 'p', servicioId: SERVICIO.id, monto: 45000, estado: 'pagado', metodoPago: 'pse', transaccionId: '1' };
    const { servicio, megapagos } = crear(pagado);
    expect(await servicio.iniciar(SERVICIO, BREB)).toEqual({ estado: 'pagado', metodo: 'pse', transactionId: '1' });
    expect(megapagos.crearTransaccionBreb).not.toHaveBeenCalled();
  });

  it('prevención de doble cobro PSE: reutiliza el enlace si tiene menos de 2 minutos', async () => {
    const pagoPendiente: Pago = { id: 'p-1', servicioId: SERVICIO.id, monto: 45000, estado: 'pendiente', metodoPago: 'pse', transaccionId: '1' };
    const { servicio, repo, megapagos } = crear(pagoPendiente);
    vi.mocked(repo.listarIntentosPendientes).mockResolvedValue([
      {
        id: 'int-pse',
        pagoId: 'p-1',
        servicioId: SERVICIO.id,
        metodoPago: 'pse',
        idRequest: 'REQ123',
        transaccionId: 'tx-pse',
        estado: 'pendiente',
        creadoAt: new Date(Date.now() - 30 * 1000).toISOString(),
        payloadRespuesta: { pseURL: 'https://pse.test/activo' },
      },
    ]);

    const res = await servicio.iniciar(SERVICIO, PSE);
    expect(res).toEqual(
      expect.objectContaining({
        estado: 'pendiente',
        metodo: 'pse',
        transactionId: 'tx-pse',
        pseURL: 'https://pse.test/activo',
      }),
    );
    expect(megapagos.crearTransaccionPSE).not.toHaveBeenCalled();
  });

  it('prevención de doble cobro: reutiliza el intento pendiente activo sin crear otra transacción en Megapagos', async () => {
    const pagoPendiente: Pago = { id: 'p-1', servicioId: SERVICIO.id, monto: 45000, estado: 'pendiente', metodoPago: 'breb', transaccionId: '1' };
    const { servicio, repo, megapagos } = crear(pagoPendiente);
    vi.mocked(repo.listarIntentosPendientes).mockResolvedValue([
      {
        id: 'int-existente',
        pagoId: 'p-1',
        servicioId: SERVICIO.id,
        metodoPago: 'breb',
        idRequest: null,
        transaccionId: 'tx-previa',
        estado: 'pendiente',
        creadoAt: new Date().toISOString(),
        expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        payloadRespuesta: { key: '@LLAVE_PREVIA', base64Qr: 'qr_previo' },
      },
    ]);

    const res = await servicio.iniciar(SERVICIO, BREB);
    expect(res).toEqual(
      expect.objectContaining({
        estado: 'pendiente',
        metodo: 'breb',
        transactionId: 'tx-previa',
        key: '@LLAVE_PREVIA',
      }),
    );
    expect(megapagos.crearTransaccionBreb).not.toHaveBeenCalled();
  });



  it('concurrencia: dos peticiones simultáneas usan el lock por servicio y solo crean una transacción en Megapagos', async () => {
    const pagoPendiente: Pago = { id: 'p-1', servicioId: SERVICIO.id, monto: 45000, estado: 'pendiente', metodoPago: 'pse', transaccionId: '1' };
    const { servicio, megapagos, repo } = crear(pagoPendiente);
    const intentosEnRepo: any[] = [];
    vi.mocked(repo.listarIntentosPendientes).mockImplementation(async () => [...intentosEnRepo]);
    vi.mocked(repo.registrarIntento).mockImplementation(async (datos) => {
      intentosEnRepo.push({
        id: 'int-1',
        pagoId: 'p-1',
        servicioId: datos.servicioId,
        metodoPago: datos.metodoPago,
        idRequest: datos.idRequest,
        transaccionId: datos.transaccionId,
        estado: 'pendiente',
        creadoAt: new Date().toISOString(),
        payloadRespuesta: datos.payload,
        expiraEn: datos.expiraEn,
      });
      return 'int-1';
    });

    const [res1, res2] = await Promise.all([
      servicio.iniciar(SERVICIO, PSE),
      servicio.iniciar(SERVICIO, PSE),
    ]);

    expect(megapagos.crearTransaccionPSE).toHaveBeenCalledTimes(1);
    expect(res1.transactionId).toBe('17288');
    expect(res2.transactionId).toBe('17288');
    expect(res2.pseURL).toBe('https://pse.test/pagar');
  });

  it('permite cambiar de método si el intento pendiente era de otro método (ej. Bre-B a PSE)', async () => {
    const pagoPendiente: Pago = { id: 'p-1', servicioId: SERVICIO.id, monto: 45000, estado: 'pendiente', metodoPago: 'breb', transaccionId: '1' };
    const { servicio, megapagos, repo } = crear(pagoPendiente);
    vi.mocked(repo.listarIntentosPendientes).mockResolvedValue([
      {
        id: 'int-breb',
        pagoId: 'p-1',
        servicioId: SERVICIO.id,
        metodoPago: 'breb',
        idRequest: null,
        transaccionId: 'tx-breb',
        estado: 'pendiente',
        creadoAt: new Date().toISOString(),
        expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        payloadRespuesta: { key: '@k', base64Qr: 'qr' },
      },
    ]);

    const res = await servicio.iniciar(SERVICIO, PSE);
    expect(res.metodo).toBe('pse');
    expect(res.transactionId).toBe('17288');
    expect(megapagos.crearTransaccionPSE).toHaveBeenCalledTimes(1);
  });

  it('un pago reembolsado no se vuelve a cobrar (409)', async () => {
    const reembolsado: Pago = { id: 'p', servicioId: SERVICIO.id, monto: 1, estado: 'reembolsado', metodoPago: 'pse', transaccionId: '1' };
    await expect(crear(reembolsado).servicio.iniciar(SERVICIO, PSE)).rejects.toThrow(ConflictException);
  });

  it('si Megapagos falla responde 503 con un mensaje fijo (sin el detalle de la pasarela)', async () => {
    const { servicio, megapagos, repo } = crear();
    vi.mocked(megapagos.crearTransaccionPSE).mockRejectedValue(new Error('Megapagos rechazó: token interno xyz'));
    const error = await servicio.iniciar(SERVICIO, PSE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as Error).message).toBe(MSG_PASARELA_NO_DISPONIBLE);
    expect(repo.registrarIntento).not.toHaveBeenCalled();
  });

  it('si la base dice que el pago ya está cerrado → 409; otro error de la base → 500 genérico', async () => {
    const a = crear();
    vi.mocked(a.repo.registrarIntento).mockRejectedValue(new PagoYaCerradoError('ES409'));
    await expect(a.servicio.iniciar(SERVICIO, PSE)).rejects.toThrow(ConflictException);

    const b = crear();
    vi.mocked(b.repo.registrarIntento).mockRejectedValue(new Error('connection reset'));
    const error = await b.servicio.iniciar(SERVICIO, PSE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InternalServerErrorException);
    expect((error as Error).message).not.toContain('connection');
  });
});
