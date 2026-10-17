import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, type Href } from 'expo-router';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { alRenovarSesion } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import type { NotificacionChatUI } from '../domain/mensaje';
import { chatApi } from '../infrastructure/chat.api';
import {
  BannerNotificacionInApp,
  type DatosNotificacionChat,
} from '../presentation/BannerNotificacionInApp';

export { type NotificacionChatUI };

const NOTIF_STORAGE_KEY = 'lavacarti.notif_pendientes';

async function guardarNotificacionesLocales(userId: string, lista: NotificacionChatUI[]) {
  try {
    const raw = JSON.stringify(lista);
    const clave = `${NOTIF_STORAGE_KEY}.${userId}`;
    if (Platform.OS === 'web') {
      // En Web, usar sessionStorage en lugar de localStorage para no persistir datos sensibles indefinidamente
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(clave, raw);
      }
    } else {
      await SecureStore.setItemAsync(clave, raw);
    }
  } catch {}
}

async function cargarNotificacionesLocales(userId: string): Promise<NotificacionChatUI[]> {
  try {
    const clave = `${NOTIF_STORAGE_KEY}.${userId}`;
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

interface ChatNotificacionesContextValue {
  notificaciones: NotificacionChatUI[];
  conteoNoLeidas: number;
  mostrarNotificacion: (datos: DatosNotificacionChat) => void;
  removerNotificacion: (mensajeId: string) => void;
  removerNotificacionesPorServicio: (servicioId: string) => void;
  registrarChatActivo: (servicioId: string | null) => void;
  limpiarTodas: () => void;
  recargarNotificaciones: () => Promise<void>;
}

const ChatNotificacionesContext = createContext<ChatNotificacionesContextValue>({
  notificaciones: [],
  conteoNoLeidas: 0,
  mostrarNotificacion: () => {},
  removerNotificacion: () => {},
  removerNotificacionesPorServicio: () => {},
  registrarChatActivo: () => {},
  limpiarTodas: () => {},
  recargarNotificaciones: async () => {},
});

export const useChatNotificaciones = () => useContext(ChatNotificacionesContext);

export function ChatNotificacionesProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [notificacion, setNotificacion] = useState<DatosNotificacionChat | null>(null);
  const [notificaciones, setNotificaciones] = useState<NotificacionChatUI[]>([]);
  const cacheNombres = useRef<Map<string, { nombre: string; rol: string }>>(new Map());
  const canalRef = useRef<any>(null);
  const chatActivoRef = useRef<string | null>(null);
  const inicializadoRef = useRef(false);

  const registrarChatActivo = useCallback((servicioId: string | null) => {
    chatActivoRef.current = servicioId;
  }, []);

  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const userRoleRef = useRef(user?.role);
  useEffect(() => {
    userRoleRef.current = user?.role;
  }, [user?.role]);

  const conocidasRef = useRef<Set<string>>(new Set());

  // El servidor (mensajes con leido_at nulo) es la fuente de verdad de la campana.
  const recargarNotificaciones = useCallback(async () => {
    const userId = user?.id;
    if (!userId) return;
    try {
      const remotas = (await chatApi.obtenerNotificacionesNoLeidas()).filter(
        (n) => !(pathnameRef.current.includes(n.servicioId) && pathnameRef.current.includes('/chat')),
      );
      const primera = !inicializadoRef.current;
      const nuevas = remotas.filter((n) => !conocidasRef.current.has(n.id));
      for (const n of remotas) conocidasRef.current.add(n.id);
      if (!primera && nuevas.length > 0) {
        const ultima = nuevas[0];
        setNotificacion({
          servicioId: ultima.servicioId,
          remitenteNombre: ultima.remitenteNombre,
          remitenteRol: ultima.remitenteRol,
          contenido: ultima.contenido,
        });
      }
      inicializadoRef.current = true;
      setNotificaciones(remotas);
      await guardarNotificacionesLocales(userId, remotas);
    } catch {
      if (!inicializadoRef.current) {
        const locales = await cargarNotificacionesLocales(userId);
        inicializadoRef.current = true;
        setNotificaciones(locales);
      }
    }
  }, [user?.id]);

  // Sincronización inicial, sondeo periódico y al volver la app a primer plano
  useEffect(() => {
    if (!user?.id) return;
    conocidasRef.current = new Set();
    void recargarNotificaciones();
    const intervalo = setInterval(() => void recargarNotificaciones(), 8000);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') void recargarNotificaciones();
    });
    return () => {
      clearInterval(intervalo);
      sub.remove();
    };
  }, [user?.id, recargarNotificaciones]);

  useEffect(() => {
    if (!user?.id) {
      inicializadoRef.current = false;
      const t = setTimeout(() => {
        setNotificaciones([]);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [user?.id]);

  // Guardar notificaciones localmente cuando cambien, sólo tras la carga inicial
  useEffect(() => {
    if (user?.id && inicializadoRef.current) {
      void guardarNotificacionesLocales(user.id, notificaciones);
    }
  }, [user?.id, notificaciones]);

  const removerNotificacionesPorServicio = useCallback((servicioId: string) => {
    setNotificaciones((prev) => prev.filter((n) => n.servicioId !== servicioId));
    setNotificacion((actual) => (actual?.servicioId === servicioId ? null : actual));
  }, []);

  const removerNotificacion = useCallback((mensajeId: string) => {
    setNotificaciones((prev) => prev.filter((n) => n.id !== mensajeId));
  }, []);

  const limpiarTodas = useCallback(() => {
    setNotificaciones([]);
    setNotificacion(null);
  }, []);

  // Canal persistente global de notificaciones: solo se monta una vez por sesión de usuario
  useEffect(() => {
    if (!user?.id) {
      if (canalRef.current) {
        const supabase = obtenerSupabase();
        void supabase.removeChannel(canalRef.current);
        canalRef.current = null;
      }
      return;
    }

    let subscrito = true;
    const supabase = obtenerSupabase();

    const inicializarRealtime = async () => {
      const accessToken = await tokenStorage.getAccess();
      if (accessToken) {
        await supabase.realtime.setAuth(accessToken);
      }

      if (canalRef.current) {
        try {
          await supabase.removeChannel(canalRef.current);
        } catch {}
        canalRef.current = null;
      }

      const idUnico = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const canal = supabase
        .channel(`notif-chat-${user.id}-${idUnico}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'mensajes',
          },
          (payload) => {
            if (!subscrito) return;
            const nuevo = payload.new as {
              id: string;
              servicio_id: string;
              remitente_id: string;
              contenido: string;
              created_at?: string;
            };
            if (!nuevo || nuevo.remitente_id === user.id) return;

            // Si la ruta actual indica que está dentro del chat de este servicio, no notificar
            const rutaActual = pathnameRef.current;
            if (rutaActual.includes(nuevo.servicio_id) && rutaActual.includes('/chat')) {
              return;
            }

            const rolActual = userRoleRef.current;
            const rolOpuesto = rolActual === 'conductor' ? 'Cliente' : 'Conductor';
            const nombreInicial = cacheNombres.current.get(nuevo.servicio_id)?.nombre || rolOpuesto;

            const nuevaNotif: NotificacionChatUI = {
              id: nuevo.id || `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              servicioId: nuevo.servicio_id,
              remitenteId: nuevo.remitente_id,
              remitenteNombre: nombreInicial,
              remitenteRol: rolOpuesto,
              contenido: nuevo.contenido,
              creadoAt: nuevo.created_at || new Date().toISOString(),
            };

            conocidasRef.current.add(nuevaNotif.id);

            // Mostrar banner in-app de inmediato
            setNotificacion({
              servicioId: nuevo.servicio_id,
              remitenteNombre: nombreInicial,
              remitenteRol: rolOpuesto,
              contenido: nuevo.contenido,
            });

            // Acumular en la lista de la campana de notificaciones de inmediato
            setNotificaciones((prev) => {
              if (prev.some((n) => n.id === nuevaNotif.id)) return prev;
              return [nuevaNotif, ...prev];
            });

            // Si no teníamos el nombre en caché, consultar en segundo plano y enriquecerlo
            if (!cacheNombres.current.has(nuevo.servicio_id)) {
              void chatApi.consultarEstado(nuevo.servicio_id)
                .then((estado) => {
                  if (estado?.otroParticipante?.nombre && subscrito) {
                    const nombreReal = estado.otroParticipante.nombre;
                    const rolReal = estado.otroParticipante.rol === 'conductor' ? 'Conductor' : 'Cliente';
                    cacheNombres.current.set(nuevo.servicio_id, {
                      nombre: nombreReal,
                      rol: rolReal,
                    });
                    setNotificaciones((prev) =>
                      prev.map((n) =>
                        n.servicioId === nuevo.servicio_id && n.remitenteNombre === rolOpuesto
                          ? { ...n, remitenteNombre: nombreReal, remitenteRol: rolReal }
                          : n,
                      ),
                    );
                    setNotificacion((actual) =>
                      actual?.servicioId === nuevo.servicio_id && actual.remitenteNombre === rolOpuesto
                        ? { ...actual, remitenteNombre: nombreReal, remitenteRol: rolReal }
                        : actual,
                    );
                  }
                })
                .catch(() => {});
            }
          },
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'mensajes',
          },
          (payload) => {
            if (!subscrito) return;
            const actualizado = payload.new as {
              id: string;
              servicio_id: string;
              leido_at: string | null;
            };
            if (actualizado?.leido_at) {
              setNotificaciones((prev) => {
                if (!prev.some((n) => n.id === actualizado.id)) return prev;
                return prev.filter((n) => n.id !== actualizado.id);
              });
            }
          },
        )
        .subscribe();

      canalRef.current = canal;
    };

    void inicializarRealtime();

    const desuscribirRenovacion = alRenovarSesion((nuevoToken) => {
      void supabase.realtime.setAuth(nuevoToken);
    });

    return () => {
      subscrito = false;
      desuscribirRenovacion();
      if (canalRef.current) {
        void supabase.removeChannel(canalRef.current);
        canalRef.current = null;
      }
    };
  }, [user?.id]);

  const alPresionarNotificacion = (servicioId: string) => {
    removerNotificacionesPorServicio(servicioId);
    router.push(`/servicios/${servicioId}/chat` as Href);
  };

  return (
    <ChatNotificacionesContext.Provider
      value={{
        notificaciones,
        conteoNoLeidas: notificaciones.length,
        mostrarNotificacion: setNotificacion,
        removerNotificacion,
        removerNotificacionesPorServicio,
        registrarChatActivo,
        limpiarTodas,
        recargarNotificaciones,
      }}
    >
      {children}
      <BannerNotificacionInApp
        notificacion={notificacion}
        onPress={alPresionarNotificacion}
        onDismiss={() => setNotificacion(null)}
      />
    </ChatNotificacionesContext.Provider>
  );
}
