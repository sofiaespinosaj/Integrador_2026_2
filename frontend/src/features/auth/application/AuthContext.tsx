import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi, type DatosPerfil, type DatosRegistro } from '@/features/auth/infrastructure/auth';
import { alExpirarSesion, refrescarSesion, SesionExpirada } from '@/core/api/client';
import type { TipoDocumento } from '@/core/legal/documentos';
import type { AuthUser, RolRegistrable, Sesion } from '@/features/auth/domain/tipos';
import { iniciarSesionConGoogle } from '@/features/auth/infrastructure/google';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { estadoDe, type Estado } from '@/features/auth/domain/estado';
import { limpiarHistorialChatbot } from '@/features/chatbot/domain/conversacionChatbot';
import { chatbotSessionStorage } from '@/features/chatbot/infrastructure/chatbotSessionStorage';
import { mensajeCuentaEliminada } from '@/features/cuenta/domain/cuenta';

export type { Estado };


const MSG_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';

interface AuthContextValue {
  estado: Estado;
  user: AuthUser | null;
  // Mensaje para mostrar en el login (p. ej. sesión expirada).
  aviso: string | null;
  limpiarAviso: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (datos: DatosRegistro) => Promise<void>;
  // No hace nada si la persona cancela en la pantalla de Google.
  loginConGoogle: () => Promise<void>;
  completarRegistro: (rol: RolRegistrable, aceptaciones: TipoDocumento[]) => Promise<void>;
  updateProfile: (datos: DatosPerfil) => Promise<void>;
  refrescarUsuario: () => Promise<void>;
  logout: () => Promise<void>;
  // La cuenta se eliminó (HU33): cierra la sesión local con el aviso, SIN llamar a /auth/logout (la cuenta ya no existe).
  cuentaEliminada: (diditPendiente: boolean) => Promise<void>;
  reintentar: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>('cargando');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cerrarLocal = useCallback(async (mensaje: string | null) => {
    await tokenStorage.clear();
    await chatbotSessionStorage.limpiarSessionId();
    limpiarHistorialChatbot();
    setUser(null);
    setAviso(mensaje);
    setEstado('sinSesion');
  }, []);

  // Los tokens ya están guardados (por refrescarSesion o por aplicarSesion).
  const entrar = useCallback(async (sesion: Sesion) => {
    setUser(sesion.user);
    setAviso(null);
    setEstado(estadoDe(sesion.user));
  }, []);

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
      void chatbotSessionStorage.limpiarSessionId();
      limpiarHistorialChatbot();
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
      loginConGoogle: async () => {
        const sesion = await iniciarSesionConGoogle();
        if (sesion) await aplicarSesion(sesion);
      },
      // Después de asignar el rol se renueva la sesión para que el JWT lo traiga (RF-30).
      completarRegistro: async (rol, aceptaciones) => {
        await authApi.completeRegistration({ rol, aceptaciones });
        await entrar(await refrescarSesion());
      },
      updateProfile: async (datos) => {
        await authApi.updateProfile(datos);
        await entrar(await refrescarSesion());
      },
      refrescarUsuario: async () => {
        const sesion = await refrescarSesion();
        await entrar(sesion);
      },
      // Se borran los tokens del dispositivo aunque falle la llamada a la API (RF-18).
      logout: async () => {
        await authApi.logout().catch(() => {});
        await cerrarLocal(null);
      },
      cuentaEliminada: (diditPendiente) => cerrarLocal(mensajeCuentaEliminada(diditPendiente)),
      reintentar: () => {
        setEstado('cargando');
        void iniciar();
      },
    }),
    [estado, user, aviso, aplicarSesion, entrar, cerrarLocal, iniciar],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
