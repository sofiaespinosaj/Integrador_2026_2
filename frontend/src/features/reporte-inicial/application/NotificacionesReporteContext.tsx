import type { RealtimeChannel } from '@supabase/supabase-js';
import { useRouter, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { alRenovarSesion } from '@/core/api/client';
import { obtenerSupabase } from '@/core/lib/supabase';
import { useAuth } from '@/features/auth/application/AuthContext';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { agregarNueva, contarNoLeidas, leerNotificacion, marcarLeidaEnLista, type NotificacionReporte } from '../domain/notificaciones';
import { reporteApi } from '../infrastructure/reporteApi';
import { BannerNotificacionReporte } from '../presentation/BannerNotificacionReporte';

// HU15 · D13 · RH15-81 — Notificaciones del reporte en TIEMPO REAL. Al iniciar sesión carga las del usuario (por el backend) y se suscribe por Supabase Realtime a
// los INSERT de «notificaciones» filtrados por su user_id (la RLS de la migración E solo le deja ver las suyas). Cuando llega una, la agrega primero y muestra un
// aviso arriba de la pantalla. Las notificaciones NO desaparecen: tocarlas las marca leídas (por el backend) y se quedan en el apartado «Notificaciones».
interface ValorContexto {
  notificaciones: NotificacionReporte[];
  noLeidas: number;
  marcarLeida: (id: string) => void;
  recargar: () => Promise<void>;
}

const Contexto = createContext<ValorContexto>({ notificaciones: [], noLeidas: 0, marcarLeida: () => undefined, recargar: async () => undefined });

// La lista va atada al usuario: al cambiar de cuenta no se ve nada de la anterior.
interface Estado {
  userId: string | null;
  lista: NotificacionReporte[];
}

// Junta lo que trajo el backend con lo que llegó en tiempo real mientras tanto (sin repetir).
const unir = (actual: NotificacionReporte[], delServidor: NotificacionReporte[]) =>
  actual.filter((n) => !delServidor.some((s) => s.id === n.id)).reduce((acc, n) => agregarNueva(acc, n), delServidor);

export function NotificacionesReporteProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? null;
  const [estado, setEstado] = useState<Estado>({ userId: null, lista: [] });
  const [aviso, setAviso] = useState<NotificacionReporte | null>(null);
  const canal = useRef<RealtimeChannel | null>(null);

  const notificaciones = userId !== null && estado.userId === userId ? estado.lista : [];
  const avisoVisible = userId !== null ? aviso : null;

  const cambiarLista = (uid: string, cambio: (lista: NotificacionReporte[]) => NotificacionReporte[]) =>
    setEstado((e) => ({ userId: uid, lista: cambio(e.userId === uid ? e.lista : []) }));

  const recargar = async () => {
    if (userId === null) return;
    try {
      const delServidor = await reporteApi.notificaciones();
      cambiarLista(userId, (actual) => unir(actual, delServidor));
    } catch {
      // Sin conexión: se queda lo que había.
    }
  };

  const marcarLeida = (id: string) => {
    if (userId === null) return;
    cambiarLista(userId, (lista) => marcarLeidaEnLista(lista, id));
    reporteApi.marcarNotificacionLeida(id).catch(() => undefined);
  };

  // Sesión: cargar y escuchar en tiempo real.
  useEffect(() => {
    if (userId === null) return undefined;
    const supabase = obtenerSupabase();
    let vivo = true;
    const traer = () => {
      reporteApi
        .notificaciones()
        .then((delServidor) => vivo && setEstado((e) => ({ userId, lista: unir(e.userId === userId ? e.lista : [], delServidor) })))
        .catch(() => undefined);
    };
    traer();

    const conectar = async () => {
      const token = await tokenStorage.getAccess();
      if (token) await supabase.realtime.setAuth(token);
      if (!vivo) return;
      canal.current = supabase
        .channel(`notif-reporte-${userId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificaciones', filter: `user_id=eq.${userId}` }, (payload) => {
          const nueva = leerNotificacion(payload.new);
          if (!vivo || !nueva) return;
          setEstado((e) => ({ userId, lista: agregarNueva(e.userId === userId ? e.lista : [], nueva) }));
          setAviso(nueva);
        })
        .subscribe();
    };
    void conectar();

    const desuscribirRenovacion = alRenovarSesion((nuevoToken) => {
      void supabase.realtime.setAuth(nuevoToken);
    });
    const estadoApp = AppState.addEventListener('change', (e) => {
      if (e === 'active') traer();
    });

    return () => {
      vivo = false;
      desuscribirRenovacion();
      estadoApp.remove();
      if (canal.current) {
        void supabase.removeChannel(canal.current);
        canal.current = null;
      }
    };
  }, [userId]);

  const abrir = (n: NotificacionReporte) => {
    setAviso(null);
    marcarLeida(n.id);
    router.push(n.ruta as Href);
  };

  const valor: ValorContexto = { notificaciones, noLeidas: contarNoLeidas(notificaciones), marcarLeida, recargar };

  return (
    <Contexto.Provider value={valor}>
      {children}
      <BannerNotificacionReporte notificacion={avisoVisible} onAbrir={abrir} onCerrar={() => setAviso(null)} />
    </Contexto.Provider>
  );
}

export const useNotificacionesReporte = (): ValorContexto => useContext(Contexto);
