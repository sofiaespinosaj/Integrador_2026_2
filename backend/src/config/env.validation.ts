const REQUIRED_BASE = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

// La API no arranca si falta alguna variable obligatoria.
export function validateEnv(config: Record<string, unknown>) {
  const isTest = config.NODE_ENV === 'test' || process.env.NODE_ENV === 'test';
  const required = isTest
    ? REQUIRED_BASE
    : ([...REQUIRED_BASE, 'BANCARIO_ENCRYPTION_KEY', 'MEGAPAGOS_API_URL', 'MEGAPAGOS_USER'] as const);

  const missing = required.filter(
    (name) => typeof config[name] !== 'string' || config[name] === '',
  );
  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias: ${missing.join(', ')}. ` +
        'Copia backend/.env.example como backend/.env y complétalo.',
    );
  }

  // SEC-04: Fail-Safe initialization para autenticación con pasarela Megapagos
  if (!isTest && !config.MEGAPAGOS_PASS && !config.MEGAPAGOS_AUTH_KEY) {
    throw new Error(
      'Faltan variables de autenticación de Megapagos: define MEGAPAGOS_PASS o MEGAPAGOS_AUTH_KEY en backend/.env.',
    );
  }

  return config;
}
