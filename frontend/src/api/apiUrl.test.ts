import { describe, expect, it } from 'vitest';
import { resolverApiUrl } from './apiUrl';

describe('resolverApiUrl', () => {
  it('usa EXPO_PUBLIC_API_URL si está definida', () => {
    expect(resolverApiUrl('https://api.flashwash.co', '172.20.10.2:8081')).toBe('https://api.flashwash.co');
  });

  it.each([
    ['172.20.10.2:8081', 'http://172.20.10.2:3000'],
    ['192.168.1.3:8081', 'http://192.168.1.3:3000'],
    ['localhost:8081', 'http://localhost:3000'],
  ])('sin variable, toma la IP de Expo (%s → %s)', (hostUri, esperada) => {
    expect(resolverApiUrl(undefined, hostUri)).toBe(esperada);
  });

  it.each([['abc123.exp.direct'], [undefined]])('con túnel o sin hostUri (%s) pide definir la variable', (hostUri) => {
    expect(() => resolverApiUrl(undefined, hostUri)).toThrow('define EXPO_PUBLIC_API_URL');
  });
});
