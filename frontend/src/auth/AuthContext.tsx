import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi, type DatosRegistro } from '../api/auth';
import { alExpirarSesion, refrescarSesion, SesionExpirada } from '../api/client';
import type { AuthUser, Sesion } from '../api/tipos';
import { tokenStorage } from './tokenStorage';

// cargando: arranque · sinConexion: no se pudo validar la sesión por falta de red (design.md §5.2)
export type Estado = 'cargando' | 'sinConexion' | 'sinSesion' | 'sinRol' | 'conSesion';

const MSG_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';
// Hasta que exista «Completa tu registro» (T26), una cuenta sin rol no puede usar la App.
const MSG_SIN_ROL = 'Tu cuenta no tiene un rol asignado. Escríbenos para ayudarte';

interface AuthContextValue {
  estado: Estado;
  user: AuthUser | null;
  // Mensaje para mostrar en el login (p. ej. sesión expirada).
  aviso: string | null;
  limpiarAviso: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (datos: DatosRegistro) => Promise<void>;
  logout: () => Promise<void>;
  reintentar: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>('cargando');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cerrarLocal = useCallback(async (mensaje: string | null) => {
    await tokenStorage.clear();
    setUser(null);
    setAviso(mensaje);
    setEstado('sinSesion');
  }, []);

  // Los tokens ya están guardados (por refrescarSesion o por aplicarSesion).
  const entrar = useCallback(
    async (sesion: Sesion) => {
      if (!sesion.user.role) {
        await authApi.logout().catch(() => {});
        await cerrarLocal(MSG_SIN_ROL);
        return;
      }
      setUser(sesion.user);
      setAviso(null);
      setEstado('conSesion');
    },
    [cerrarLocal],
  );

  const aplicarSesion = useCallback(
    async (sesion: Sesion) => {
      await tokenStorage.set(sesion.accessToken, sesion.refreshToken);
      await entrar(sesion);
    },
    [entrar],
  );

  // Al abrir la App: si hay sesión guardada, se renueva y se entra directo (RF-17, D-10).
  const iniciar = useCallback(async () => {
    if (!(await tokenStorage.getRefresh())) {
      setEstado('sinSesion');
      return;
    }
    try {
      await entrar(await refrescarSesion());
    } catch (error) {
      if (error instanceof SesionExpirada) await cerrarLocal(MSG_EXPIRADA);
      // Sin red o servidor apagado: no se borra la sesión, se ofrece reintentar.
      else setEstado('sinConexion');
    }
  }, [entrar, cerrarLocal]);

  useEffect(() => {
    alExpirarSesion(() => {
      setUser(null);
      setAviso(MSG_EXPIRADA);
      setEstado('sinSesion');
    });
    // Como callback de una promesa: los cambios de estado ocurren fuera del cuerpo del efecto.
    void Promise.resolve().then(iniciar);
  }, [iniciar]);

  const value = useMemo<AuthContextValue>(
    () => ({
      estado,
      user,
      aviso,
      limpiarAviso: () => setAviso(null),
      login: async (email, password) => aplicarSesion(await authApi.login(email, password)),
      register: async (datos) => aplicarSesion(await authApi.register(datos)),
      // Se borran los tokens del dispositivo aunque falle la llamada a la API (RF-18).
      logout: async () => {
        await authApi.logout().catch(() => {});
        await cerrarLocal(null);
      },
      reintentar: () => {
        setEstado('cargando');
        void iniciar();
      },
    }),
    [estado, user, aviso, aplicarSesion, cerrarLocal, iniciar],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
