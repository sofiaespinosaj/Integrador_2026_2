import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter, usePathname, type Href } from 'expo-router';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { alRenovarSesion } from '@/core/api/client';
import { obtenerSupabase } from '@/core/lib/supabase';
import { useAuth } from '@/features/auth/application/AuthContext';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { listarServicios } from '../infrastructure/servicios.api';
import {
  BannerNotificacionLavado,
  type DatosNotificacionLavado,
} from '../presentation/BannerNotificacionLavado';

export interface NotificacionLavadoItem extends DatosNotificacionLavado {
  leida: boolean;
  creadoAt: string;
}

interface NotificacionesLavadoContextValue {
  notificaciones: NotificacionLavadoItem[];
  noLeidas: number;
  marcarLeida: (id: string) => void;
  removerNotificacion: (id: string) => void;
  limpiarTodas: () => void;
  recargar: () => Promise<void>;
  notificar: (datos: Omit<DatosNotificacionLavado, 'id'>) => void;
}

const STORAGE_KEY = 'lavacarti.notif_lavado';

async function guardarLocales(userId: string, lista: NotificacionLavadoItem[]) {
  try {
    const raw = JSON.stringify(lista);
    const clave = `${STORAGE_KEY}.${userId}`;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(clave, raw);
      }
    } else {
      await SecureStore.setItemAsync(clave, raw);
    }
  } catch {}
}

async function cargarLocales(userId: string): Promise<NotificacionLavadoItem[]> {
  try {
    const clave = `${STORAGE_KEY}.${userId}`;
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage.getItem(clave) : null;
    } else {
      raw = await SecureStore.getItemAsync(clave);
    }
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

const NotificacionesLavadoContext = createContext<NotificacionesLavadoContextValue>({
  notificaciones: [],
  noLeidas: 0,
  marcarLeida: () => {},
  removerNotificacion: () => {},
  limpiarTodas: () => {},
  recargar: async () => {},
  notificar: () => {},
});

export const useNotificacionesLavado = () => useContext(NotificacionesLavadoContext);

export function NotificacionesLavadoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const esCliente = user?.role === 'cliente';

  const [notificaciones, setNotificaciones] = useState<NotificacionLavadoItem[]>([]);
  const [aviso, setAviso] = useState<DatosNotificacionLavado | null>(null);

  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const estadosPreviosRef = useRef<Map<string, string>>(new Map());
  const canalRef = useRef<any>(null);
  const inicializadoRef = useRef(false);

  // Guardar en almacenamiento seguro cuando cambie
  useEffect(() => {
    if (userId && inicializadoRef.current) {
      void guardarLocales(userId, notificaciones);
    }
  }, [userId, notificaciones]);

  const emitirNotificacion = useCallback(
    (datos: Omit<DatosNotificacionLavado, 'id'>) => {
      const id = `notif-lav-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const nueva: NotificacionLavadoItem = {
        ...datos,
        id,
        leida: false,
        creadoAt: new Date().toISOString(),
      };

      setNotificaciones((prev) => [nueva, ...prev]);

      // Si no está ya viendo el detalle de este servicio, mostrar banner emergente
      if (!pathnameRef.current?.includes(datos.servicioId)) {
        setAviso({
          id,
          servicioId: datos.servicioId,
          tipo: datos.tipo,
          titulo: datos.titulo,
          texto: datos.texto,
          ruta: datos.ruta,
        });
      }
    },
    [],
  );

  // Sondeo y detección de transiciones de lavado sobre servicios activos
  const verificarTransiciones = useCallback(async () => {
    if (!userId || !esCliente) return;

    try {
      const activos = await listarServicios('activos');

      if (!inicializadoRef.current) {
        const locales = await cargarLocales(userId);
        setNotificaciones(locales);
        for (const s of activos) {
          estadosPreviosRef.current.set(s.id, s.estado);
        }
        inicializadoRef.current = true;
        return;
      }

      for (const s of activos) {
        const previo = estadosPreviosRef.current.get(s.id);
        const actual = s.estado;

        if (previo && previo !== actual) {
          if (actual === 'lavado_en_proceso' && previo !== 'lavado_en_proceso') {
            emitirNotificacion({
              servicioId: s.id,
              tipo: 'lavado_iniciado',
              titulo: '¡Lavado en proceso!',
              texto: 'El conductor ha iniciado el lavado de tu vehículo y ha compartido fotos del avance.',
              ruta: `/servicios/${encodeURIComponent(s.id)}`,
            });
          } else if (actual === 'lavado_terminado' && previo !== 'lavado_terminado') {
            emitirNotificacion({
              servicioId: s.id,
              tipo: 'lavado_terminado',
              titulo: '¡Lavado completado!',
              texto: 'El lavado de tu vehículo ha finalizado. Revisa las fotografías finales del resultado.',
              ruta: `/servicios/${encodeURIComponent(s.id)}`,
            });
          }
        }

        estadosPreviosRef.current.set(s.id, actual);
      }
    } catch {
      // Sin conexión: continuar con estado actual
    }
  }, [userId, esCliente, emitirNotificacion]);

  // Sincronización periódica y al volver a primer plano
  useEffect(() => {
    if (!userId || !esCliente) {
      inicializadoRef.current = false;
      estadosPreviosRef.current.clear();
      queueMicrotask(() => {
        setNotificaciones((prev) => (prev.length > 0 ? [] : prev));
      });
      return;
    }

    const timerInicial = setTimeout(() => {
      void verificarTransiciones();
    }, 0);
    const intervalo = setInterval(() => void verificarTransiciones(), 10000);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void verificarTransiciones();
    });

    return () => {
      clearTimeout(timerInicial);
      clearInterval(intervalo);
      sub.remove();
    };
  }, [userId, esCliente, verificarTransiciones]);

  // Canal Supabase Realtime para capturar actualizaciones instantáneas de servicios
  useEffect(() => {
    if (!userId || !esCliente) return;

    let vivo = true;
    const supabase = obtenerSupabase();

    const conectar = async () => {
      const token = await tokenStorage.getAccess();
      if (token) await supabase.realtime.setAuth(token);
      if (!vivo) return;

      const canal = supabase
        .channel(`notif-lavado-cliente-${userId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'servicios' },
          (payload) => {
            if (!vivo) return;
            const updated = payload.new as { id?: string; estado?: string };
            if (!updated?.id || !updated?.estado) return;

            const previo = estadosPreviosRef.current.get(updated.id);
            const actual = updated.estado;

            if (previo && previo !== actual) {
              if (actual === 'lavado_en_proceso') {
                emitirNotificacion({
                  servicioId: updated.id,
                  tipo: 'lavado_iniciado',
                  titulo: '¡Lavado en proceso!',
                  texto: 'El conductor ha iniciado el lavado de tu vehículo y ha compartido fotos del avance.',
                  ruta: `/servicios/${encodeURIComponent(updated.id)}`,
                });
              } else if (actual === 'lavado_terminado') {
                emitirNotificacion({
                  servicioId: updated.id,
                  tipo: 'lavado_terminado',
                  titulo: '¡Lavado completado!',
                  texto: 'El lavado de tu vehículo ha finalizado. Revisa las fotografías finales del resultado.',
                  ruta: `/servicios/${encodeURIComponent(updated.id)}`,
                });
              }
              estadosPreviosRef.current.set(updated.id, actual);
            }
          },
        )
        .subscribe();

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
  }, [userId, esCliente, emitirNotificacion]);

  const marcarLeida = useCallback((id: string) => {
    setNotificaciones((prev) =>
      prev.map((n) => (n.id === id ? { ...n, leida: true } : n)),
    );
  }, []);

  const removerNotificacion = useCallback((id: string) => {
    setNotificaciones((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const limpiarTodas = useCallback(() => {
    setNotificaciones([]);
    setAviso(null);
  }, []);

  const abrirNotificacion = (n: DatosNotificacionLavado) => {
    setAviso(null);
    marcarLeida(n.id);
    router.push(n.ruta as Href);
  };

  const noLeidas = notificaciones.filter((n) => !n.leida).length;

  return (
    <NotificacionesLavadoContext.Provider
      value={{
        notificaciones,
        noLeidas,
        marcarLeida,
        removerNotificacion,
        limpiarTodas,
        recargar: verificarTransiciones,
        notificar: emitirNotificacion,
      }}
    >
      {children}
      <BannerNotificacionLavado
        notificacion={aviso}
        onAbrir={abrirNotificacion}
        onCerrar={() => setAviso(null)}
      />
    </NotificacionesLavadoContext.Provider>
  );
}
