import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MegapagosClient } from './megapagos.client.js';
import { CryptoMegapagosService } from './crypto-megapagos.service.js';

describe('MegapagosClient', () => {
  let client: MegapagosClient;
  let mockConfig: ConfigService;
  let mockCrypto: CryptoMegapagosService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'MEGAPAGOS_API_URL') return 'https://qaapi.megapagos.co:50443/api';
        if (key === 'MEGAPAGOS_USER') return 'nataliaceballos1703@gmail.com';
        if (key === 'MEGAPAGOS_PASS') return 'T3x5@FR$Ei';
        if (key === 'MEGAPAGOS_RETURN_URL') return 'lavavirtual://pago-completado';
        return undefined;
      }),
    } as unknown as ConfigService;

    mockCrypto = {
      cifrarPayload: vi.fn().mockResolvedValue('cifrado_base64_mock'),
      obtenerLlavePublica: vi.fn().mockResolvedValue('mock_pem'),
    } as unknown as CryptoMegapagosService;

    client = new MegapagosClient(mockConfig, mockCrypto);
  });

  it('inicia sesión en Megapagos y almacena el token en memoria', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          token: {
            accessToken: 'token_jwt_valido_123',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const token = await client.obtenerToken();
    expect(token).toBe('token_jwt_valido_123');

    // Segunda llamada debe salir de la caché
    const token2 = await client.obtenerToken();
    expect(token2).toBe('token_jwt_valido_123');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });

  it('obtiene la lista de bancos PSE y filtra la opción por defecto (código 0)', async () => {
    const mockFetch = vi
      .fn()
      // Primera llamada: login
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { token: { accessToken: 'token_123' } } }),
      })
      // Segunda llamada: get-banks
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            { financialInstitutionCode: '0', financialInstitutionName: 'Seleccione su banco' },
            { financialInstitutionCode: '1007', financialInstitutionName: 'BANCOLOMBIA' },
            { financialInstitutionCode: '1051', financialInstitutionName: 'DAVIPLATA' },
          ],
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const bancos = await client.obtenerBancosPSE();
    expect(bancos).toHaveLength(2);
    expect(bancos[0]).toEqual({ bankCode: '1007', bankName: 'BANCOLOMBIA' });
    expect(bancos[1]).toEqual({ bankCode: '1051', bankName: 'DAVIPLATA' });

    vi.unstubAllGlobals();
  });

  it('crea una transacción PSE y retorna pseURL y transactionId', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { token: { accessToken: 'token_123' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            pseURL: 'https://registro.pse.com.co/iniciar-sesion',
            transactionId: 'TX-PSE-7890',
            trazabilityCode: '0001234',
          },
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const resultado = await client.crearTransaccionPSE({
      monto: 55000,
      descripcion: 'Lavado general',
      referencia: 'REF-001',
      bancoCodigo: '1007',
      numeroDocumento: '1053800000',
      nombres: 'Natalia',
      apellidos: 'Ceballos',
      email: 'natalia@gmail.com',
      telefono: '3001234567',
    });

    expect(resultado.pseURL).toBe('https://registro.pse.com.co/iniciar-sesion');
    expect(resultado.transactionId).toBe('TX-PSE-7890');
    expect(mockCrypto.cifrarPayload).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          extraData: expect.objectContaining({
            idtiposolicitud: 5,
            idtipooperacion: 5,
            linkcode: '-1',
            solicitudenvio: 'N',
          }),
          step1: expect.objectContaining({
            value: 55000,
            total_amount: 55000,
            requested_units: 1,
            idimpuesto: 21,
          }),
          step3: expect.objectContaining({
            payment_method: 'pse',
            biller_name: 'Natalia Ceballos',
            biller_email: 'natalia@gmail.com',
            payment_info: expect.objectContaining({
              pse_bank: '1007',
              pse_person_type: 'person',
              pse_document: '1053800000',
              pse_name: 'Natalia Ceballos',
              pse_phone: '3001234567',
              pse_document_type: 'CedulaDeCiudadania',
            }),
          }),
        }),
      }),
    );

    vi.unstubAllGlobals();
  });

  it('crea una transacción Bre-B y retorna key, base64Qr y transactionId', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { token: { accessToken: 'token_123' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            key: 'BREB-KEY-9988',
            base64Qr: 'data:image/png;base64,iVBORw0KGgo...',
            expirationDate: '2026-10-28T10:00:00Z',
            transactionId: 'TX-BREB-1234',
          },
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const resultado = await client.crearTransaccionBreb({
      monto: 35000,
      descripcion: 'Lavado express',
      referencia: 'REF-BREB-001',
      idempotencyKey: 'd1982b6c-1342-4f38-bc02-0e5a953e5e49',
      numeroDocumento: '1053800000',
      nombres: 'Natalia',
      apellidos: 'Ceballos',
      email: 'natalia@gmail.com',
      telefono: '3001234567',
    });

    expect(resultado.key).toBe('BREB-KEY-9988');
    expect(resultado.base64Qr).toContain('base64');
    expect(resultado.transactionId).toBe('TX-BREB-1234');

    expect(mockCrypto.cifrarPayload).toHaveBeenCalledWith(
      expect.objectContaining({
        merchant: {
          userId: '3464',
          operationTypeId: 5,
          requestTypeId: 12,
          linkCode: '-1',
        },
        item: expect.objectContaining({
          unitPrice: 35000,
          quantity: 1,
          amount: 35000,
        }),
        payer: {
          name: 'Natalia Ceballos',
          email: 'natalia@gmail.com',
        },
        termsAccepted: true,
      }),
    );

    vi.unstubAllGlobals();
  });

  it('consulta el estado de transacción y mapea correctamente a los 4 estados exactos', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { token: { accessToken: 'token_123' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { estado: 1 } }), // Aprobada
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { estado: 9 } }), // Rechazada
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { estado: 11 } }), // Pendiente
      });
    vi.stubGlobal('fetch', mockFetch);

    const res1 = await client.consultarEstadoTransaccion('TX-1');
    expect(res1.estado).toBe('pagado');

    const res2 = await client.consultarEstadoTransaccion('TX-2');
    expect(res2.estado).toBe('fallido');

    const res3 = await client.consultarEstadoTransaccion('TX-3');
    expect(res3.estado).toBe('pendiente');

    vi.unstubAllGlobals();
  });

  it('rechaza URLs de retorno con prefijos maliciosos y usa el valor por defecto', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { token: { accessToken: 'token_123' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            pseURL: 'https://registro.pse.com.co/test',
            transactionId: 'TX-PSE-EVIL',
          },
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    await client.crearTransaccionPSE({
      monto: 50000,
      descripcion: 'Lavado',
      referencia: 'REF-EVIL',
      bancoCodigo: '1007',
      numeroDocumento: '1053800000',
      email: 'user@test.com',
      telefono: '3001234567',
      urlRetorno: 'https://lavacarti.com.attacker.com/steal-token',
    });

    const callArgs = (mockCrypto.cifrarPayload as any).mock.calls.at(-1)[0];
    const externalUrl = callArgs.data.extraData.externalurl;
    expect(externalUrl).not.toContain('attacker.com');
    expect(externalUrl).toContain('https://lavacarti.com/pagos/respuesta/');

    vi.unstubAllGlobals();
  });
});
