import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import crypto from 'node:crypto';

export interface EnvelopeMegapagos {
  encryptedKey: string;
  encryptedData: string;
}

@Injectable()
export class CryptoMegapagosService {
  private readonly logger = new Logger(CryptoMegapagosService.name);
  private cachedPublicKeyPem: string | null = null;
  private keyCachedAt: number = 0;
  private readonly TTL_KEY_MS = 12 * 60 * 60 * 1000; // 12 horas de caché

  constructor(private readonly config: ConfigService) {}

  /**
   * Obtiene la llave pública RSA de Megapagos (en formato PEM).
   * La descarga de GET /api/key/public y la almacena en caché en memoria.
   */
  async obtenerLlavePublica(): Promise<string> {
    const ahora = Date.now();
    if (this.cachedPublicKeyPem && ahora - this.keyCachedAt < this.TTL_KEY_MS) {
      return this.cachedPublicKeyPem;
    }

    const apiUrl = this.config.get<string>('MEGAPAGOS_API_URL') || 'https://qaapi.megapagos.co:50443/api';
    const url = `${apiUrl.replace(/\/$/, '')}/key/public`;

    try {
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) {
        throw new Error(`Error HTTP ${resp.status} al consultar la llave pública de Megapagos`);
      }
      const json = await resp.json();
      // Megapagos retorna { data: { public_key: "<base64_pem>" } } o similar
      const rawKey = json?.data?.public_key || json?.public_key;
      if (!rawKey) {
        throw new Error('La respuesta de Megapagos no contiene public_key');
      }

      // Si viene codificada en base64, se decodifica a ASCII PEM
      let pem = rawKey;
      if (!rawKey.includes('-----BEGIN PUBLIC KEY-----')) {
        pem = Buffer.from(rawKey, 'base64').toString('utf8');
      }

      const cleanPem = pem.trim();
      this.cachedPublicKeyPem = cleanPem;
      this.keyCachedAt = ahora;
      this.logger.log('Llave pública de Megapagos actualizada en memoria exitosamente');
      return cleanPem;
    } catch (error) {
      this.logger.error(`Fallo al obtener llave pública de Megapagos: ${(error as Error).message}`);
      // Si ya teníamos una llave en caché, la conservamos como fallback
      if (this.cachedPublicKeyPem) return this.cachedPublicKeyPem;
      throw error;
    }
  }

  /**
   * Cifra un payload de datos de negocio con el esquema híbrido de Megapagos:
   * 1. Clave simétrica AES de 256 bits (32 bytes aleatorios) y vector IV de 16 bytes.
   * 2. Cifrado de datos con AES-256-CBC.
   * 3. Cifrado de la clave AES con la llave pública RSA usando RSA-OAEP con hash SHA-1.
   * 4. Retorna el sobre codificado en Base64 según el estándar de Megapagos.
   */
  async cifrarPayload(payload: unknown, llavePublicaPemPersonalizada?: string): Promise<string> {
    const publicKeyPem = llavePublicaPemPersonalizada || (await this.obtenerLlavePublica());
    const dataString = typeof payload === 'string' ? payload : JSON.stringify(payload);

    // 1. Clave AES y Vector IV
    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(16);

    // 2. Cifrar datos con AES-256-CBC
    const cipher = crypto.createCipheriv('aes-256-cbc', aesKey, iv);
    let ciphertextBase64 = cipher.update(dataString, 'utf8', 'base64');
    ciphertextBase64 += cipher.final('base64');

    const encryptedDataObj = {
      iv: iv.toString('base64'),
      value: ciphertextBase64,
    };
    const encryptedData = Buffer.from(JSON.stringify(encryptedDataObj)).toString('base64');

    // 3. Cifrar clave AES con RSA-OAEP / SHA-1
    const encryptedKeyBuffer = crypto.publicEncrypt(
      {
        key: publicKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha1',
      },
      aesKey,
    );
    const encryptedKey = encryptedKeyBuffer.toString('base64');

    // 4. Empaquetar y codificar en Base64 el sobre completo
    const envelope: EnvelopeMegapagos = {
      encryptedKey,
      encryptedData,
    };

    return Buffer.from(JSON.stringify(envelope)).toString('base64');
  }

  /**
   * Descifra un sobre Base64 de Megapagos (usado para validar firmas y en pruebas).
   */
  descifrarSobre(envelopeBase64: string, privateKeyPem: string): string {
    const envelopeJson = Buffer.from(envelopeBase64, 'base64').toString('utf8');
    const envelope: EnvelopeMegapagos = JSON.parse(envelopeJson);

    // 1. Descifrar clave AES con la llave privada RSA
    const aesKey = crypto.privateDecrypt(
      {
        key: privateKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha1',
      },
      Buffer.from(envelope.encryptedKey, 'base64'),
    );

    // 2. Extraer datos cifrados y vector IV
    const encryptedDataJson = Buffer.from(envelope.encryptedData, 'base64').toString('utf8');
    const encryptedDataObj = JSON.parse(encryptedDataJson);
    const iv = Buffer.from(encryptedDataObj.iv, 'base64');

    // 3. Descifrar contenido con AES-256-CBC
    const decipher = crypto.createDecipheriv('aes-256-cbc', aesKey, iv);
    let plaintext = decipher.update(encryptedDataObj.value, 'base64', 'utf8');
    plaintext += decipher.final('utf8');

    return plaintext;
  }
}
