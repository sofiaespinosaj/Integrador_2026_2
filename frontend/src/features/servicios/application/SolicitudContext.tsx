import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/application/AuthContext';
import { huellaSolicitud, idTrasError, resolverIdSolicitud, type IdSolicitud } from '../domain/idempotencia';
import { DATOS_SOLICITUD_VACIOS, type DatosSolicitud, type ServicioCreado } from '../domain/solicitud';
import type { SeleccionLavado } from '../domain/tipos';

type CamposSeleccion = Pick<SeleccionLavado, 'tipoLavadoId' | 'vehiculoId'>;

interface Estado {
  // De quién es este estado: al cambiar de usuario o cerrar sesión se descarta.
  userId: string;
  datos: DatosSolicitud;
  idSolicitud: IdSolicitud | null;
  servicioCreado: ServicioCreado | null;
  // Desfase horario del servidor con el que se mostrará la hora del servicio creado.
  utcOffsetMinutos: number | null;
}

interface SolicitudValue {
  datos: DatosSolicitud;
  actualizar: (parcial: Partial<DatosSolicitud>) => void;
  // Id de la solicitud para este intento de confirmación (devuelve el id que hay que enviar). Se reutiliza si la
  // solicitud no cambió desde que se generó y se renueva si cambió cualquier dato o la selección.
  asegurarId: (seleccion: CamposSeleccion) => string;
  // Tras un intento fallido: conserva el id si el resultado es incierto (sin red, tiempo agotado o 5xx) y lo
  // descarta si el servidor rechazó la solicitud (4xx).
  registrarFalloDeEnvio: (error: unknown) => void;
  servicioCreado: ServicioCreado | null;
  utcOffsetMinutos: number | null;
  // Guarda el servicio creado para la pantalla de confirmación y descarta lo escrito y el id.
  registrarCreado: (servicio: ServicioCreado, utcOffsetMinutos: number) => void;
  // Descarta todo: datos, id y servicio creado.
  limpiar: () => void;
}

const SolicitudContext = createContext<SolicitudValue | null>(null);

const vacio = (userId: string): Estado => ({
  userId,
  datos: DATOS_SOLICITUD_VACIOS,
  idSolicitud: null,
  servicioCreado: null,
  utcOffsetMinutos: null,
});

// Estado de los pasos de la solicitud (HU06): dirección, indicaciones, ubicación, fecha y hora, e id de la
// solicitud. Vive SOLO en memoria: la dirección y las coordenadas son datos personales y no se guardan en el
// teléfono (ni SecureStore, ni AsyncStorage). Se descarta al terminar o al cambiar de usuario.
// Va dentro de <AuthProvider> y de <SeleccionLavadoProvider>, y fuera de las pantallas.
export function SolicitudProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [estado, setEstado] = useState<Estado | null>(null);
  // Último estado, para que las acciones lean el valor vigente aunque se llamen varias veces seguidas
  // (por ejemplo, asegurarId y luego un fallo de red) antes de que React vuelva a pintar.
  const ultimo = useRef<Estado | null>(null);

  // Si el estado guardado es de otro usuario, es como si estuviera vacío.
  const actual: Estado | null = userId ? (estado && estado.userId === userId ? estado : vacio(userId)) : null;

  const cambiar = useCallback(
    (transformar: (base: Estado) => Estado) => {
      if (!userId) return;
      const previo = ultimo.current && ultimo.current.userId === userId ? ultimo.current : vacio(userId);
      const siguiente = transformar(previo);
      ultimo.current = siguiente;
      setEstado(siguiente);
    },
    [userId],
  );

  const actualizar = useCallback(
    (parcial: Partial<DatosSolicitud>) => cambiar((e) => ({ ...e, datos: { ...e.datos, ...parcial } })),
    [cambiar],
  );

  const asegurarId = useCallback(
    (seleccion: CamposSeleccion) => {
      const base = userId && ultimo.current && ultimo.current.userId === userId ? ultimo.current : null;
      const datos = base?.datos ?? DATOS_SOLICITUD_VACIOS;
      const resuelto = resolverIdSolicitud(
        base?.idSolicitud ?? null,
        huellaSolicitud(datos, seleccion),
        () => Crypto.randomUUID(),
      );
      cambiar((e) => ({ ...e, idSolicitud: resuelto }));
      return resuelto.id;
    },
    [cambiar, userId],
  );

  const registrarFalloDeEnvio = useCallback(
    (error: unknown) => cambiar((e) => ({ ...e, idSolicitud: idTrasError(e.idSolicitud, error) })),
    [cambiar],
  );

  const registrarCreado = useCallback(
    (servicio: ServicioCreado, utcOffsetMinutos: number) =>
      cambiar((e) => ({ ...e, datos: DATOS_SOLICITUD_VACIOS, idSolicitud: null, servicioCreado: servicio, utcOffsetMinutos })),
    [cambiar],
  );

  const limpiar = useCallback(() => {
    if (!userId) return;
    cambiar(() => vacio(userId));
  }, [cambiar, userId]);

  const value = useMemo<SolicitudValue>(
    () => ({
      datos: actual?.datos ?? DATOS_SOLICITUD_VACIOS,
      actualizar,
      asegurarId,
      registrarFalloDeEnvio,
      servicioCreado: actual?.servicioCreado ?? null,
      utcOffsetMinutos: actual?.utcOffsetMinutos ?? null,
      registrarCreado,
      limpiar,
    }),
    [actual, actualizar, asegurarId, registrarFalloDeEnvio, registrarCreado, limpiar],
  );

  return <SolicitudContext.Provider value={value}>{children}</SolicitudContext.Provider>;
}

export function useSolicitud() {
  const ctx = useContext(SolicitudContext);
  if (!ctx) throw new Error('useSolicitud debe usarse dentro de <SolicitudProvider>');
  return ctx;
}
