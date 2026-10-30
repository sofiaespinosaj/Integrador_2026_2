const REQUIRED_BASE = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

// HU21: pasarela Megapagos. MEGAPAGOS_RETURN_URL apunta a GET /pagos/megapagos/retorno del backend público.
const REQUIRED_MEGAPAGOS = ['MEGAPAGOS_API_URL', 'MEGAPAGOS_USER', 'MEGAPAGOS_PASS', 'MEGAPAGOS_RETURN_URL'] as const;

// La API no arranca si falta alguna variable obligatoria.
export function validateEnv(config: Record<string, unknown>) {
  const isTest = config.NODE_ENV === 'test' || process.env.NODE_ENV === 'test';
  const required = isTest
    ? REQUIRED_BASE
    : ([...REQUIRED_BASE, 'BANCARIO_ENCRYPTION_KEY', ...REQUIRED_MEGAPAGOS] as const);

  const missing = required.filter(
    (name) => typeof config[name] !== 'string' || config[name] === '',
  );
  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias: ${missing.join(', ')}. ` +
        'Copia backend/.env.example como backend/.env y complétalo.',
    );
  }

  // Validación de seguridad para la URL de la API de Megapagos
  if (typeof config.MEGAPAGOS_API_URL === 'string' && config.MEGAPAGOS_API_URL.trim() !== '') {
    const apiUrl = (config.MEGAPAGOS_API_URL as string).trim();
    if (!apiUrl.startsWith('https://')) {
      throw new Error(
        `MEGAPAGOS_API_URL debe comenzar con https:// por seguridad (valor actual: ${apiUrl})`,
      );
    }
  }

  return config;
}
