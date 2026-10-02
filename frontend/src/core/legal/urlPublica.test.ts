import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { urlPublica } from './urlPublica';

describe('urlPublica', () => {
  const original = process.env.EXPO_PUBLIC_LEGAL_URL;
  beforeEach(() => {
    process.env.EXPO_PUBLIC_LEGAL_URL = 'https://lavado-legal.vercel.app/';
  });
  afterEach(() => {
    process.env.EXPO_PUBLIC_LEGAL_URL = original;
  });

  it('enlaza los documentos que están en el sitio', () => {
    expect(urlPublica('politica-tratamiento-datos')).toBe('https://lavado-legal.vercel.app/politica-tratamiento-datos');
    expect(urlPublica('terminos-clientes')).toBe('https://lavado-legal.vercel.app/terminos-clientes');
  });

  it('no enlaza los documentos de relleno de la migración (no existen en el sitio)', () => {
    expect(urlPublica('privacidad-1.0')).toBeNull();
    expect(urlPublica('terminos-1.0')).toBeNull();
  });

  it('sin EXPO_PUBLIC_LEGAL_URL no hay enlace', () => {
    delete process.env.EXPO_PUBLIC_LEGAL_URL;
    expect(urlPublica('terminos-clientes')).toBeNull();
  });
});
