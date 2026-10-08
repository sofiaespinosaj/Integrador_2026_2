// Prueba del cliente HTTP: una sola renovación aunque fallen varias peticiones a la vez (RF-16, D-14).
import axios, { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// expo-constants necesita React Native; en la prueba basta con su hostUri.
vi.mock('expo-constants', () => ({ default: { expoConfig: { hostUri: '10.0.0.1:8081' } } }));

// SecureStore en memoria.
const guardado = vi.hoisted(() => ({ access: null as string | null, refresh: null as string | null }));
vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: async () => guardado.access,
    getRefresh: async () => guardado.refresh,
    set: vi.fn(async (a: string, r: string) => {
      guardado.access = a;
      guardado.refresh = r;
    }),
    clear: vi.fn(async () => {
      guardado.access = null;
      guardado.refresh = null;
    }),
  },
}));

// Servidor falso: /me solo acepta el access "nuevo"; /auth/refresh canjea "r1" por ("nuevo", "r2").
let llamadasRefresh = 0;
let refreshFallaPorRed = false;

function respuesta(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  const res = { data, status, statusText: String(status), headers: {}, config, request: {} };
  if (status >= 400) throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, {}, res);
  return res;
}

const servidorFalso: AxiosAdapter = async (config) => {
  if (config.url === '/auth/refresh') {
    llamadasRefresh++;
    await new Promise((r) => setTimeout(r, 30));
    if (refreshFallaPorRed) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const { refreshToken } = JSON.parse(config.data as string);
    if (refreshToken !== 'r1') return respuesta(config, 401, { statusCode: 401, message: 'Tu sesión expiró. Inicia sesión de nuevo' });
    return respuesta(config, 200, {
      accessToken: 'nuevo',
      refreshToken: 'r2',
      expiresAt: 1,
      user: { id: 'u1', email: 'a@b.co', role: 'cliente', profileCompleted: true },
    });
  }
  if (config.url === '/auth/login') return respuesta(config, 401, { statusCode: 401, message: 'Correo o contraseña incorrectos' });
  const autorizado = config.headers.Authorization === 'Bearer nuevo';
  return autorizado ? respuesta(config, 200, { id: 'u1' }) : respuesta(config, 401, { statusCode: 401 });
};

// Las instancias de client.ts copian axios.defaults al crearse: se configura antes de importarlo.
axios.defaults.adapter = servidorFalso;
process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
const { api, alExpirarSesion, alRenovarSesion, SesionExpirada } = await import('@/core/api/client');
const { tokenStorage } = await import('@/features/auth/infrastructure/tokenStorage');

describe('cliente HTTP', () => {
  const alExpirar = vi.fn();

  beforeEach(() => {
    guardado.access = 'vencido';
    guardado.refresh = 'r1';
    llamadasRefresh = 0;
    refreshFallaPorRed = false;
    alExpirar.mockReset();
    vi.mocked(tokenStorage.clear).mockClear();
    alExpirarSesion(alExpirar);
  });

  it('tres 401 simultáneos → una sola renovación y las tres peticiones se reintentan con éxito', async () => {
    const resultados = await Promise.all([api.get('/me'), api.get('/me'), api.get('/me')]);
    expect(resultados.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(llamadasRefresh).toBe(1);
    expect(guardado).toEqual({ access: 'nuevo', refresh: 'r2' });
  });

  it('refresh token inválido → una sola renovación, borra los tokens y avisa una vez', async () => {
    guardado.refresh = 'revocado';
    const resultados = await Promise.allSettled([api.get('/me'), api.get('/me'), api.get('/me')]);
    expect(resultados.every((r) => r.status === 'rejected' && r.reason instanceof SesionExpirada)).toBe(true);
    expect(llamadasRefresh).toBe(1);
    expect(guardado).toEqual({ access: null, refresh: null });
    expect(alExpirar).toHaveBeenCalled();
  });

  it('error de red al renovar → rechaza sin cerrar la sesión', async () => {
    refreshFallaPorRed = true;
    await expect(api.get('/me')).rejects.toMatchObject({ code: 'ERR_NETWORK' });
    expect(tokenStorage.clear).not.toHaveBeenCalled();
    expect(alExpirar).not.toHaveBeenCalled();
    expect(guardado.refresh).toBe('r1');
  });

  it('un 401 del login no intenta renovar', async () => {
    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(llamadasRefresh).toBe(0);
  });

  describe('alRenovarSesion', () => {
    it('avisa a cada oyente con el access token nuevo, una vez por renovación', async () => {
      const a = vi.fn();
      const b = vi.fn();
      const quitarA = alRenovarSesion(a);
      const quitarB = alRenovarSesion(b);
      await Promise.all([api.get('/me'), api.get('/me')]);
      expect(a).toHaveBeenCalledTimes(1);
      expect(a).toHaveBeenCalledWith('nuevo');
      expect(b).toHaveBeenCalledWith('nuevo');
      quitarA();
      quitarB();
    });

    it('quitar el oyente lo deja de avisar', async () => {
      const a = vi.fn();
      alRenovarSesion(a)();
      await api.get('/me');
      expect(a).not.toHaveBeenCalled();
    });

    it('un oyente que lanza no rompe la renovación ni a los demás', async () => {
      const malo = vi.fn(() => {
        throw new Error('falla');
      });
      const bueno = vi.fn();
      const quitarMalo = alRenovarSesion(malo);
      const quitarBueno = alRenovarSesion(bueno);
      await expect(api.get('/me')).resolves.toMatchObject({ status: 200 });
      expect(bueno).toHaveBeenCalledWith('nuevo');
      quitarMalo();
      quitarBueno();
    });

    it('si la renovación falla no avisa a nadie', async () => {
      guardado.refresh = 'revocado';
      const a = vi.fn();
      const quitar = alRenovarSesion(a);
      await Promise.allSettled([api.get('/me')]);
      expect(a).not.toHaveBeenCalled();
      quitar();
    });
  });
});
