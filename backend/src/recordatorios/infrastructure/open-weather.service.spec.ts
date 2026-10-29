import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OpenWeatherService } from './open-weather.service.js';
import type { ConfigService } from '@nestjs/config';

describe('OpenWeatherService (HU39)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('no realiza petición y retorna null si OPENWEATHER_API_KEY no está configurada', async () => {
    const configMock = {
      get: vi.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const service = new OpenWeatherService(configMock);

    const resultado = await service.obtenerPronostico(5.06, -75.51);

    expect(resultado).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('retorna null si la respuesta de la API de OpenWeatherMap no es exitosa (ej. 500 o clima caído)', async () => {
    const configMock = {
      get: vi.fn().mockReturnValue('test-custom-api-key'),
    } as unknown as ConfigService;

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('API Error'),
    } as any);

    const service = new OpenWeatherService(configMock);
    const resultado = await service.obtenerPronostico(5.06, -75.51);

    expect(resultado).toBeNull();
  });

  it('realiza la consulta utilizando estrictamente la API key inyectada desde la configuración', async () => {
    const configMock = {
      get: vi.fn().mockImplementation((key: string) => {
        if (key === 'OPENWEATHER_API_KEY') return 'test-custom-api-key';
        return null;
      }),
    } as unknown as ConfigService;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        list: [
          {
            dt: 1793242800,
            weather: [{ id: 800, main: 'Clear', description: 'cielo claro' }],
            pop: 0.1,
          },
        ],
      }),
    } as any);

    const service = new OpenWeatherService(configMock);
    const resultado = await service.obtenerPronostico(5.06, -75.51);

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('appid=test-custom-api-key'),
      expect.any(Object),
    );
    expect(resultado).not.toBeNull();
    expect(resultado).toHaveLength(1);
    expect(resultado?.[0]?.weather?.[0]?.id).toBe(800);
  });
});
