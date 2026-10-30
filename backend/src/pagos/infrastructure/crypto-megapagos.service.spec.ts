import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import crypto from 'node:crypto';
import { CryptoMegapagosService, type EnvelopeMegapagos } from './crypto-megapagos.service.js';

// Lo que hace Megapagos del otro lado: abrir el sobre con su llave privada. Solo existe en las pruebas.
function descifrarSobre(envelopeBase64: string, privateKeyPem: string): string {
  const envelope: EnvelopeMegapagos = JSON.parse(Buffer.from(envelopeBase64, 'base64').toString('utf8'));
  const aesKey = crypto.privateDecrypt(
    { key: privateKeyPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' },
    Buffer.from(envelope.encryptedKey, 'base64'),
  );
  const datos = JSON.parse(Buffer.from(envelope.encryptedData, 'base64').toString('utf8'));
  const decipher = crypto.createDecipheriv('aes-256-cbc', aesKey, Buffer.from(datos.iv, 'base64'));
  return decipher.update(datos.value, 'base64', 'utf8') + decipher.final('utf8');
}

describe('CryptoMegapagosService', () => {
  let service: CryptoMegapagosService;
  let testKeyPair: { publicKey: string; privateKey: string };

  beforeEach(() => {
    const pair = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    testKeyPair = { publicKey: pair.publicKey, privateKey: pair.privateKey };

    const config = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'MEGAPAGOS_API_URL') return 'https://pasarela.test/api/';
        throw new Error(`falta ${key}`);
      }),
    } as unknown as ConfigService;
    service = new CryptoMegapagosService(config);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cifra un payload con RSA-OAEP + AES-256-CBC que la llave privada abre sin pérdida', async () => {
    const payloadPrueba = { amount: 45000, doc_type: 'CC', doc_number: '1000000000', description: 'Lavado estándar' };

    const envelopeBase64 = await service.cifrarPayload(payloadPrueba, testKeyPair.publicKey);
    const envelope = JSON.parse(Buffer.from(envelopeBase64, 'base64').toString('utf8'));
    expect(envelope).toHaveProperty('encryptedKey');
    expect(envelope).toHaveProperty('encryptedData');
    expect(envelopeBase64).not.toContain('1000000000');

    expect(JSON.parse(descifrarSobre(envelopeBase64, testKeyPair.privateKey))).toEqual(payloadPrueba);
  });

  it('cifra una cadena tal cual, sin JSON.stringify (consulta de get-info)', async () => {
    const sobre = await service.cifrarPayload('17288', testKeyPair.publicKey);
    expect(descifrarSobre(sobre, testKeyPair.privateKey)).toBe('17288');
  });

  it('descarga la llave pública de MEGAPAGOS_API_URL/key/public una sola vez (caché)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { public_key: Buffer.from(testKeyPair.publicKey).toString('base64') } }),
    });
    vi.stubGlobal('fetch', mockFetch);

    expect(await service.obtenerLlavePublica()).toBe(testKeyPair.publicKey.trim());
    expect(await service.obtenerLlavePublica()).toBe(testKeyPair.publicKey.trim());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('https://pasarela.test/api/key/public', expect.objectContaining({ method: 'GET' }));
  });

  it('si la descarga falla y no hay llave en caché, propaga el error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }));
    await expect(service.obtenerLlavePublica()).rejects.toThrow('HTTP 503');
  });
});
