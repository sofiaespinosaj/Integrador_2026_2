import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter, type Href } from 'expo-router';
import { AppState } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { alRenovarSesion } from '@/core/api/client';
import { obtenerSupabase } from '@/core/lib/supabase';
import { useAuth } from '@/features/auth/application/AuthContext';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import {
  listarRecordatorios,
  marcarRecordatorioLeido,
} from '../infrastructure/recordatoriosApi';
import { parsearRecordatorio, type RecordatorioItem } from '../domain/recordatorio';
import { BannerNotificacionRecordatorio } from '../presentation/BannerNotificacionRecordatorio';

interface RecordatoriosContextValue {
  recordatorios: RecordatorioItem[];
  noLeidas: number;
  marcarLeido: (id: string) => Promise<void>;
  recargar: () => Promise<void>;
}

const RecordatoriosContext = createContext<RecordatoriosContextValue>({
  recordatorios: [],
  noLeidas: 0,
  marcarLeido: async () => {},
  recargar: async () => {},
});

export const useRecordatorios = () => useContext(RecordatoriosContext);

export function RecordatoriosProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const esCliente = user?.role === 'cliente';

  const [recordatorios, setRecordatorios] = useState<RecordatorioItem[]>([]);
  const [aviso, setAviso] = useState<RecordatorioItem | null>(null);
  const canalRef = useRef<RealtimeChannel | null>(null);

  const cargar = useCallback(async () => {
    if (!userId || !esCliente) {
      setRecordatorios((prev) => (prev.length > 0 ? [] : prev));
      return;
    }
    try {
      const items = await listarRecordatorios();
      setRecordatorios(items);
    } catch {
      // Sin conexión
    }
  }, [userId, esCliente]);

  // Sincronización inicial y al volver a primer plano
  useEffect(() => {
    if (!userId || !esCliente) {
      queueMicrotask(() => {
        setRecordatorios((prev) => (prev.length > 0 ? [] : prev));
      });
      return;
    }

    const timer = setTimeout(() => {
      void cargar();
    }, 0);

    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void cargar();
    });

    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [userId, esCliente, cargar]);

  // Canal Supabase Realtime para notificaciones predictivas push in-app inmediatas
  useEffect(() => {
    if (!userId || !esCliente) return;

    let vivo = true;
    const supabase = obtenerSupabase();

    const conectar = async () => {
      const token = await tokenStorage.getAccess();
      if (token) await supabase.realtime.setAuth(token);
      if (!vivo) return;

      const canal = supabase
        .channel(`notif-recordatorios-${userId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'recordatorios_lavado',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            if (!vivo) return;
            const nuevo = parsearRecordatorio(payload.new);
            if (!nuevo) return;

            setRecordatorios((prev) => [nuevo, ...prev.filter((r) => r.id !== nuevo.id)]);
            setAviso(nuevo);
          },
        )
        .subscribe();

      if (!vivo) {
        void supabase.removeChannel(canal);
        return;
      }

      canalRef.current = canal;
    };

    void conectar();

    const desuscribir = alRenovarSesion((nuevoToken) => {
      void supabase.realtime.setAuth(nuevoToken);
    });

    return () => {
      vivo = false;
      desuscribir();
      if (canalRef.current) {
        void supabase.removeChannel(canalRef.current);
        canalRef.current = null;
      }
    };
  }, [userId, esCliente]);

  const marcarLeido = useCallback(async (id: string) => {
    setRecordatorios((prev) =>
      prev.map((r) => (r.id === id ? { ...r, leida: true } : r)),
    );
    await marcarRecordatorioLeido(id);
  }, []);

  const abrirRecordatorio = useCallback(
    (item: RecordatorioItem) => {
      setAviso(null);
      void marcarLeido(item.id);
      const rutaDestino = (!item.ruta || item.ruta === '/reservar-lavado' ? '/solicitar' : item.ruta) as Href;
      router.push(rutaDestino);
    },
    [marcarLeido, router],
  );

  const noLeidas = recordatorios.filter((r) => !r.leida).length;

  return (
    <RecordatoriosContext.Provider
      value={{
        recordatorios,
        noLeidas,
        marcarLeido,
        recargar: cargar,
      }}
    >
      {children}
      <BannerNotificacionRecordatorio
        recordatorio={aviso}
        onAbrir={abrirRecordatorio}
        onCerrar={() => setAviso(null)}
      />
    </RecordatoriosContext.Provider>
  );
}
