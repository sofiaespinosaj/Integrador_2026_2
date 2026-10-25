import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

@Injectable()
export class CryptoBancarioService {
  private readonly logger = new Logger(CryptoBancarioService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(private readonly config: ConfigService) {
    const rawKey = this.config.get<string>('BANCARIO_ENCRYPTION_KEY');
    const envConfig = this.config.get<string>('NODE_ENV');
    const isTest = envConfig !== undefined ? envConfig === 'test' : process.env.NODE_ENV === 'test';
    const isHex64 = Boolean(rawKey && /^[0-9a-f]{64}$/i.test(rawKey));

    if (isHex64) {
      this.key = Buffer.from(rawKey!, 'hex');
    } else {
      if (!isTest) {
        throw new Error(
          'FATAL DE SEGURIDAD: BANCARIO_ENCRYPTION_KEY debe estar configurada con exactamente 64 caracteres hexadecimales (32 bytes).',
        );
      }
      this.logger.warn(
        'BANCARIO_ENCRYPTION_KEY no configurada o no tiene 64 caracteres hex válidos. Usando fallback exclusivo de pruebas (NODE_ENV=test).',
      );
      this.key = Buffer.alloc(32, 'lavacarti-bancario-default-key-');
    }
  }

  /**
   * Cifra un número de cuenta usando AES-256-GCM.
   * Retorna formato 'iv:authTag:ciphertext' en hexadecimal.
   */
  encriptar(textoPlano: string): string {
    const iv = randomBytes(12); // 96 bits recomendados para GCM
    const cipher = createCipheriv(this.algorithm, this.key, iv);

    let encrypted = cipher.update(textoPlano, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  }

  /**
   * Descifra una cadena en formato 'iv:authTag:ciphertext'.
   */
  descifrar(textoCifrado: string): string {
    const partes = textoCifrado.split(':');
    if (partes.length !== 3) {
      throw new Error('Formato de texto cifrado inválido.');
    }

    const [ivHex, authTagHex, encryptedHex] = partes;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = createDecipheriv(this.algorithm, this.key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Genera la máscara de visualización bancaria (ej: '••••1234').
   */
  enmascarar(numeroCuenta: string): string {
    const limpia = numeroCuenta.trim().replace(/\s+/g, '');
    if (limpia.length <= 4) {
      return `••••${limpia}`;
    }
    const ultimosCuatro = limpia.slice(-4);
    return `••••${ultimosCuatro}`;
  }
}
