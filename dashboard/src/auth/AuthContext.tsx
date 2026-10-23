import { createContext, useContext, useEffect, useState, type FC, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { adminApi } from '../api/admin.api';

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
  error: string | null;
  login: (email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isAdmin: false,
  loading: true,
  error: null,
  login: async () => {},
  logout: async () => {},
});

export const AuthProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const checkAdminAccess = async (): Promise<boolean> => {
    try {
      const res = await adminApi.verificarSesion();
      if (res.administrador) {
        setIsAdmin(true);
        setError(null);
        return true;
      }
      throw new Error('Tu cuenta no tiene privilegios de administrador.');
    } catch (err: any) {
      setIsAdmin(false);
      const msg = err.message || 'Acceso restringido: no perteneces a la tabla de administradores.';
      setError(msg);
      return false;
    }
  };

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          if (mounted) setUser(data.session.user);
          await checkAdminAccess();
        } else {
          if (mounted) {
            setUser(null);
            setIsAdmin(false);
          }
        }
      } catch (e: any) {
        if (mounted) setError(e.message);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initAuth();

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        setUser(session.user);
        await checkAdminAccess();
      } else {
        setUser(null);
        setIsAdmin(false);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const login = async (email: string, pass: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: pass,
      });

      if (signInError) {
        throw new Error(signInError.message || 'Error al iniciar sesión.');
      }

      if (!data.user) {
        throw new Error('No se pudo autenticar.');
      }

      setUser(data.user);
      const ok = await checkAdminAccess();
      if (!ok) {
        await supabase.auth.signOut();
        setUser(null);
        throw new Error('Esta cuenta no está registrada como administrador.');
      }
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await supabase.auth.signOut();
      setUser(null);
      setIsAdmin(false);
      setError(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin, loading, error, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
