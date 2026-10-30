import type { ConfigService } from '@nestjs/config';
import type { CryptoMegapagosService } from './crypto-megapagos.service.js';
import { MegapagosClient, normalizarIdTransaccion, type SolicitudPagoPSE } from './megapagos.client.js';

const ENV: Record<string, string> = {
  MEGAPAGOS_API_URL: 'https://pasarela.test/api/',
  MEGAPAGOS_USER: '"comercio"',
  MEGAPAGOS_PASS: 'clave$$segura',
  MEGAPAGOS_RETURN_URL: 'https://backend.test/pagos/megapagos/retorno/',
};

const PSE: SolicitudPagoPSE = {
  monto: 45000.4,
  descripcion: 'Pago lavado: General - LAVA-1',
  idRequest: 'ABCDEF0123456789AB',
  bancoCodigo: '1007',
  personType: 'person',
  documentType: 'CedulaDeCiudadania',
  numeroDocumento: '1000000000',
  fullname: 'Ana Pérez',
  email: 'ana@correo.test',
  telefono: '3000000000',
  address: 'Calle 1 # 2-3',
};

function respuesta(ok: boolean, json: unknown, status = ok ? 200 : 500) {
  return { ok, status, json: async () => json };
}

const LOGIN = respuesta(true, { data: { token: { accessToken: 'jwt' }, comercio: { idusuario: 777 } } });

function crear(env: Record<string, string> = ENV) {
  const config = {
    get: vi.fn((k: string) => env[k]),
    getOrThrow: vi.fn((k: string) => {
      if (!env[k]) throw new Error(`falta ${k}`);
      return env[k];
    }),
  } as unknown as ConfigService;
  const crypto = { cifrarPayload: vi.fn().mockResolvedValue('SOBRE') } as unknown as CryptoMegapagosService;
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  return { client: new MegapagosClient(config, crypto), crypto, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizarIdTransaccion', () => {
  it('decodifica el id cuando llega en base64 y deja los numéricos tal cual', () => {
    expect(normalizarIdTransaccion('MTcyODg=')).toBe('17288');
    expect(normalizarIdTransaccion('17288')).toBe('17288');
    expect(normalizarIdTransaccion('TX-ABC')).toBe('TX-ABC');
  });
});

describe('MegapagosClient', () => {
  it('login: limpia comillas, convierte «$$» en «$», guarda el token y no repite el login', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValue(LOGIN);
    expect(await client.obtenerToken()).toBe('jwt');
    expect(await client.obtenerToken()).toBe('jwt');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://pasarela.test/api/user/login-comercio');
    expect(JSON.parse(init.body)).toEqual(expect.objectContaining({ user: 'comercio', pass: 'clave$segura' }));
  });

  it('login fallido: error sin el detalle de la pasarela', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValue(respuesta(false, { error: 'usuario bloqueado 123' }, 401));
    await expect(client.obtenerToken()).rejects.toThrow('Fallo de autenticación en Megapagos');
  });

  it('sin MEGAPAGOS_API_URL no usa ninguna URL por defecto', async () => {
    const { client } = crear({ ...ENV, MEGAPAGOS_API_URL: '' });
    await expect(client.obtenerToken()).rejects.toThrow('falta MEGAPAGOS_API_URL');
  });

  it('bancos: filtra la opción 0 y usa la caché', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(
      respuesta(true, {
        data: [
          { financialInstitutionCode: '0', financialInstitutionName: 'Seleccione' },
          { financialInstitutionCode: '1007', financialInstitutionName: ' BANCOLOMBIA ' },
        ],
      }),
    );
    expect(await client.obtenerBancosPSE()).toEqual([{ bankCode: '1007', bankName: 'BANCOLOMBIA' }]);
    expect(await client.obtenerBancosPSE()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('PSE: la URL de retorno sale SOLO de MEGAPAGOS_RETURN_URL + idRequest, con el id de comercio del login', async () => {
    const { client, crypto, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(
      respuesta(true, { data: { pseURL: 'https://pse.test/pagar', transactionId: 'MTcyODg=' } }),
    );

    expect(await client.crearTransaccionPSE(PSE)).toEqual({ pseURL: 'https://pse.test/pagar', transactionId: '17288' });

    const payload = vi.mocked(crypto.cifrarPayload).mock.calls[0][0] as {
      data: { extraData: Record<string, string>; step1: Record<string, number>; step3: Record<string, unknown> };
    };
    expect(payload.data.extraData.externalurl).toBe('https://backend.test/pagos/megapagos/retorno/ABCDEF0123456789AB');
    expect(payload.data.extraData.idusuario).toBe('777');
    expect(payload.data.step1.value).toBe(45000);
    expect(payload.data.step3.biller_email).toBe('ana@correo.test');
    expect(payload.data.step3.biller_name).toBe('Ana Perez');
    expect(payload.data.step3.payment_info).toEqual({
      pse_bank: '1007',
      pse_person_type: 'person',
      pse_document: '1000000000',
      pse_name: 'Ana Perez',
      pse_phone: '3000000000',
      pse_document_type: 'CedulaDeCiudadania',
    });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://pasarela.test/api/transaction/create');
    expect(JSON.parse(init.body)).toEqual({ data: 'SOBRE' });
  });

  it('MEGAPAGOS_USER_ID manda sobre el id del login', async () => {
    const { client, crypto, fetchMock } = crear({ ...ENV, MEGAPAGOS_USER_ID: ' 4242 ' });
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(respuesta(true, { data: { pseURL: 'u', transactionId: '1' } }));
    await client.crearTransaccionPSE(PSE);
    const payload = vi.mocked(crypto.cifrarPayload).mock.calls[0][0] as { data: { extraData: { idusuario: string } } };
    expect(payload.data.extraData.idusuario).toBe('4242');
  });

  it('sin id de comercio (ni env ni login) no crea la transacción', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: { token: { accessToken: 'jwt' } } }));
    await expect(client.crearTransaccionPSE(PSE)).rejects.toThrow('id de comercio');
  });

  it('PSE rechazado o incompleto → error sin detalle de la pasarela', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(respuesta(false, { message: 'detalle interno' }, 400));
    await expect(client.crearTransaccionPSE(PSE)).rejects.toThrow('Megapagos rechazó la creación PSE');
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: { pseURL: 'u' } }));
    await expect(client.crearTransaccionPSE(PSE)).rejects.toThrow('incompleta');
  });

  it('Bre-B: manda el Idempotency-Key recibido y el nombre sin tildes', async () => {
    const { client, crypto, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(
      respuesta(true, { data: { key: '@LLAVE', base64Qr: 'qr', expirationDate: '2026-10-29T10:15:00Z', transactionId: 17289 } }),
    );
    const res = await client.crearTransaccionBreb({
      monto: 45000,
      descripcion: 'Pago lavado',
      idempotencyKey: '7f1b5f8e-0a4c-4c1e-9d5a-2b9c1d3e4f50',
      nombre: 'José Ñuñez',
      email: ' ANA@Correo.test ',
    });
    expect(res).toEqual({ key: '@LLAVE', base64Qr: 'qr', expirationDate: '2026-10-29T10:15:00Z', transactionId: '17289' });
    expect(fetchMock.mock.calls[1][1].headers['Idempotency-Key']).toBe('7f1b5f8e-0a4c-4c1e-9d5a-2b9c1d3e4f50');
    const payload = vi.mocked(crypto.cifrarPayload).mock.calls[0][0] as { payer: { name: string; email: string } };
    expect(payload.payer).toEqual({ name: 'Jose Nunez', email: 'ana@correo.test' });
  });

  it.each([
    [1, 'pagado'],
    [9, 'fallido'],
    [109, 'fallido'],
    [11, 'pendiente'],
    [12, 'reembolsado'],
    [77, 'pendiente'],
  ])('get-info: el código %i se normaliza a «%s»', async (codigo, estado) => {
    const { client, crypto, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(respuesta(true, { data: { status: codigo } }));
    expect((await client.consultarEstadoTransaccion('MTcyODg=')).estado).toBe(estado);
    // La consulta va cifrada y con el id ya normalizado.
    expect(crypto.cifrarPayload).toHaveBeenCalledWith('17288');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ transactionId: 'SOBRE' });
  });

  it('get-info con error HTTP nunca da por pagado: queda pendiente', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValueOnce(LOGIN).mockResolvedValueOnce(respuesta(false, {}, 502));
    expect(await client.consultarEstadoTransaccion('1')).toEqual({ estado: 'pendiente', mensaje: 'HTTP 502' });
  });

  it('todas las peticiones HTTP hacia Megapagos configuran AbortSignal con timeout', async () => {
    const { client, fetchMock } = crear();
    fetchMock.mockResolvedValue(LOGIN);

    // 1. Login
    await client.obtenerToken();
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);

    // 2. Bancos PSE
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: [] }));
    await client.obtenerBancosPSE();
    expect(fetchMock.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);

    // 3. PSE Create
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: { pseURL: 'https://pse.test', transactionId: '123' } }));
    await client.crearTransaccionPSE(PSE);
    expect(fetchMock.mock.calls[2][1].signal).toBeInstanceOf(AbortSignal);

    // 4. Bre-B Create
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: { key: '@k', base64Qr: 'qr', transactionId: '124' } }));
    await client.crearTransaccionBreb({
      monto: 10000,
      descripcion: 'test',
      idempotencyKey: '7f1b5f8e-0a4c-4c1e-9d5a-2b9c1d3e4f50',
      nombre: 'Test',
      email: 'test@correo.com',
    });
    expect(fetchMock.mock.calls[3][1].signal).toBeInstanceOf(AbortSignal);

    // 5. Consultar Estado (get-info)
    fetchMock.mockResolvedValueOnce(respuesta(true, { data: { status: 1 } }));
    await client.consultarEstadoTransaccion('123');
    expect(fetchMock.mock.calls[4][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('si fetch aborta por timeout en una petición a Megapagos, la llamada falla con error de timeout', async () => {
    const { client, fetchMock } = crear();
    const abortErr = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    fetchMock.mockRejectedValueOnce(abortErr);

    await expect(client.obtenerToken()).rejects.toThrow();
  });
});
