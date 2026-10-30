import { describe, it, expect } from 'vitest';
import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  it('permite MEGAPAGOS_API_URL con protocolo https://', () => {
    const config = {
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'test-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
      MEGAPAGOS_API_URL: 'https://qa.megapagos.co:50443',
    };

    expect(() => validateEnv(config)).not.toThrow();
  });

  it('rechaza MEGAPAGOS_API_URL si no inicia con https://', () => {
    const config = {
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'test-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
      MEGAPAGOS_API_URL: 'http://inseguro.megapagos.co',
    };

    expect(() => validateEnv(config)).toThrow(
      /MEGAPAGOS_API_URL debe comenzar con https:\/\/ por seguridad/,
    );
  });

  it('rechaza si faltan variables obligatorias base', () => {
    const config = {
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://example.supabase.co',
    };

    expect(() => validateEnv(config)).toThrow(/Faltan variables de entorno obligatorias/);
  });
});

