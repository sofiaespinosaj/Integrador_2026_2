import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import crypto from 'node:crypto';
import { CryptoMegapagosService } from './crypto-megapagos.service.js';

describe('CryptoMegapagosService', () => {
  let service: CryptoMegapagosService;
  let mockConfig: ConfigService;
  let testKeyPair: { publicKey: string; privateKey: string };

  beforeEach(() => {
    // Generar llaves RSA reales para las pruebas unitarias
    const pair = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    testKeyPair = { publicKey: pair.publicKey, privateKey: pair.privateKey };

    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'MEGAPAGOS_API_URL') return 'https://qaapi.megapagos.co:50443/api';
        return undefined;
      }),
    } as unknown as ConfigService;

    service = new CryptoMegapagosService(mockConfig);
  });

  it('cifra un payload con RSA-OAEP + AES-256-CBC y puede ser descifrado correctamente', async () => {
    const payloadPrueba = {
      amount: 45000,
      doc_type: 'CC',
      doc_number: '1053800000',
      description: 'Lavado estándar en lavadero',
    };

    const envelopeBase64 = await service.cifrarPayload(payloadPrueba, testKeyPair.publicKey);
    expect(typeof envelopeBase64).toBe('string');
    expect(envelopeBase64.length).toBeGreaterThan(100);

    // Verificar que el sobre Base64 contiene la estructura requerida
    const envelopeJson = Buffer.from(envelopeBase64, 'base64').toString('utf8');
    const envelope = JSON.parse(envelopeJson);
    expect(envelope).toHaveProperty('encryptedKey');
    expect(envelope).toHaveProperty('encryptedData');

    // Descifrar con la clave privada y comprobar coincidencia exacta
    const plaintext = service.descifrarSobre(envelopeBase64, testKeyPair.privateKey);
    const objetoRecuperado = JSON.parse(plaintext);
    expect(objetoRecuperado).toEqual(payloadPrueba);
  });

  it('almacena en caché la llave pública obtenida de la API para no consultar la red en cada pago', async () => {
    const base64Key = Buffer.from(testKeyPair.publicKey).toString('base64');
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { public_key: base64Key } }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const key1 = await service.obtenerLlavePublica();
    const key2 = await service.obtenerLlavePublica();

    expect(key1).toBe(testKeyPair.publicKey.trim());
    expect(key2).toBe(testKeyPair.publicKey.trim());
    // Solo debe haber llamado a fetch una única vez gracias al caché
    expect(mockFetch).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});
