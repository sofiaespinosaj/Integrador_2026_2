import { describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CryptoBancarioService } from './crypto-bancario.service.js';

describe('CryptoBancarioService', () => {
  // Clave ficticia de prueba (mock) de 32 bytes (64 caracteres hex).
  // NUNCA debe ser una clave real de producción ni la del archivo .env.
  const CLAVE_TEST = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const config = new ConfigService({
    BANCARIO_ENCRYPTION_KEY: CLAVE_TEST,
  });
  const service = new CryptoBancarioService(config);

  it('debe encriptar y desencriptar un número de cuenta correctamente', () => {
    const cuentaOriginal = '123456789012';
    const encriptado = service.encriptar(cuentaOriginal);

    expect(encriptado).not.toBe(cuentaOriginal);
    expect(encriptado.split(':').length).toBe(3);

    const desencriptado = service.descifrar(encriptado);
    expect(desencriptado).toBe(cuentaOriginal);
  });

  it('debe enmascarar mostrando solo los últimos 4 dígitos', () => {
    expect(service.enmascarar('123456789012')).toBe('••••9012');
    expect(service.enmascarar('3001234567')).toBe('••••4567');
    expect(service.enmascarar('123')).toBe('••••123');
  });

  it('falla al descifrar si el tag de autenticación o contenido es alterado', () => {
    const cuentaOriginal = '987654321';
    const encriptado = service.encriptar(cuentaOriginal);
    const partes = encriptado.split(':');
    // Alteramos el payload cifrado
    const alterado = `${partes[0]}:${partes[1]}:deadbeef`;

    expect(() => service.descifrar(alterado)).toThrow();
  });
});
