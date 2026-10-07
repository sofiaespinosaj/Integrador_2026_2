import { create, isAxiosError, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { resolverApiUrl } from './apiUrl';
import type { Sesion } from '@/features/auth/domain/tipos';

const baseURL = resolverApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri);

export const api = create({ baseURL, timeout: 10_000 });
// Solo para /auth/refresh: sin interceptores, para no entrar en un ciclo de renovaciones.
const sinInterceptores = create({ baseURL, timeout: 10_000 });

// El refresh token no sirve (inválido, usado o revocado): hay que iniciar sesión de nuevo.
export class SesionExpirada extends Error {
  constructor() {
    super('Tu sesión expiró. Inicia sesión de nuevo');
  }
}

let enCurso: Promise<Sesion> | null = null;

// Quienes necesitan el access token nuevo apenas se renueva (por ejemplo, el canal en vivo de la HU09).
const alRenovar = new Set<(accessToken: string) => void>();
export function alRenovarSesion(callback: (accessToken: string) => void): () => void {
  alRenovar.add(callback);
  return () => {
    alRenovar.delete(callback);
  };
}

// Única función que renueva la sesión en toda la App (D-14). Quien llame mientras hay una
// renovación en curso recibe la misma promesa, así el refresh token nunca se usa dos veces.
// Solo guarda los tokens nuevos: no borra nada ni cambia el estado; eso lo decide quien llama.
export function refrescarSesion(): Promise<Sesion> {
  if (!enCurso) {
    enCurso = (async () => {
      const refreshToken = await tokenStorage.getRefresh();
      if (!refreshToken) throw new SesionExpirada();
      try {
        const { data } = await sinInterceptores.post<Sesion>('/auth/refresh', { refreshToken });
        await tokenStorage.set(data.accessToken, data.refreshToken);
        // Un oyente que falle no debe romper la renovación.
        for (const callback of alRenovar) {
          try {
            callback(data.accessToken);
          } catch {
            /* se ignora a propósito */
          }
        }
        return data;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) throw new SesionExpirada();
        throw error;
      }
    })().finally(() => {
      enCurso = null;
    });
  }
  return enCurso;
}

// AuthContext registra aquí qué hacer cuando la sesión ya no se puede renovar.
let onSesionExpirada: () => void = () => {};
export function alExpirarSesion(callback: () => void) {
  onSesionExpirada = callback;
}

api.interceptors.request.use(async (config) => {
  const token = await tokenStorage.getAccess();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const SIN_RENOVAR = ['/auth/login', '/auth/register', '/auth/refresh'];

// Ante un 401: renueva una sola vez y reintenta la petición (RF-14, RF-16).
api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
  if (
    error.response?.status !== 401 ||
    !original ||
    original._retry ||
    SIN_RENOVAR.includes(original.url ?? '')
  ) {
    throw error;
  }
  original._retry = true;

  try {
    await refrescarSesion();
  } catch (fallo) {
    if (fallo instanceof SesionExpirada) {
      await tokenStorage.clear();
      onSesionExpirada();
    }
    // Error de red: se rechaza la petición sin cerrar la sesión.
    throw fallo;
  }
  return api(original);
});

// Mensaje para mostrar en pantalla: el de la API (ya viene en español) o uno de conexión.
export function mensajeDeError(error: unknown): string {
  if (error instanceof SesionExpirada) return error.message;
  if (isAxiosError(error)) {
    const message = (error.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
    if (!error.response) return 'No se pudo conectar con el servidor';
  }
  return 'Ocurrió un error inesperado. Intenta de nuevo';
}
