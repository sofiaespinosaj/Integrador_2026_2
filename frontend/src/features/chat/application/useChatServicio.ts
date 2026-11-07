import { useCallback, useEffect, useRef, useState } from 'react';
import { alRenovarSesion, mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { esAvisoChatPendiente } from '../domain/aviso-chat';
import type { EstadoChatServicioUI, MensajeUI } from '../domain/mensaje';
import { abrirCanalChat, type CanalChat } from '../infrastructure/canalChat';
import { chatApi } from '../infrastructure/chat.api';
import { useChatNotificaciones } from './ChatNotificacionesContext';

function deduplicar(lista: MensajeUI[]): MensajeUI[] {
  const mapa = new Map<string, MensajeUI>();
  for (const item of lista) {
    mapa.set(item.id, item);
  }
  return Array.from(mapa.values());
}

export function useChatServicio(servicioId: string, estaEnFoco: boolean = true) {
  const { user } = useAuth();
  const { removerNotificacionesPorServicio } = useChatNotificaciones();
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [estadoChat, setEstadoChat] = useState<EstadoChatServicioUI | null>(null);
  const [mensajes, setMensajes] = useState<MensajeUI[]>([]);
  const [enviando, setEnviando] = useState(false);
  // HU45: el servidor pidió aceptar el aviso del chat (403 con código). Hasta aceptar no se carga ni se escucha nada.
  const [avisoPendiente, setAvisoPendiente] = useState(false);

  const enFocoRef = useRef(estaEnFoco);
  const canalRef = useRef<CanalChat | null>(null);
  const estadoRef = useRef<EstadoChatServicioUI | null>(null);

  useEffect(() => {
    enFocoRef.current = estaEnFoco;
  }, [estaEnFoco]);

  useEffect(() => {
    estadoRef.current = estadoChat;
  }, [estadoChat]);

  useEffect(() => {
    if (estaEnFoco && !avisoPendiente) {
      removerNotificacionesPorServicio(servicioId);
      void chatApi.marcarLeido(servicioId).catch(() => {});
    }
  }, [servicioId, estaEnFoco, avisoPendiente, removerNotificacionesPorServicio]);

  const marcarLeidosRemotos = useCallback(async () => {
    try {
      await chatApi.marcarLeido(servicioId);
    } catch {
      // No bloquear la UI si falla el acuse de lectura
    }
  }, [servicioId]);

  // Devuelve verdadero si cargó el historial; falso si falló o si falta aceptar el aviso del chat. Con `silencioso` un
  // fallo no muestra la pantalla de error (se usa en la recarga que sigue a abrir el canal).
  const cargar = useCallback(async (opciones?: { silencioso?: boolean }): Promise<boolean> => {
    try {
      const data = await chatApi.obtenerHistorialYEstado(servicioId);
      setError(null);
      setEstadoChat(data.estado);
      const otroNombreReal = data.estado.otroParticipante?.nombre;
      const otroRolReal = data.estado.otroParticipante?.rol;

      setMensajes((prev) => {
        const base = data.mensajes.map((m) => {
          if (
            m.remitenteId !== user?.id &&
            (!m.remitenteNombre || m.remitenteNombre === 'Participante') &&
            otroNombreReal
          ) {
            return {
              ...m,
              remitenteNombre: otroNombreReal,
              remitenteRol: otroRolReal ?? m.remitenteRol,
            };
          }
          return m;
        });

        const idsBase = new Set(base.map((m) => m.id));
        const extras = prev
          .filter((m) => !idsBase.has(m.id))
          .map((m) => {
            if (
              m.remitenteId !== user?.id &&
              (!m.remitenteNombre || m.remitenteNombre === 'Participante') &&
              otroNombreReal
            ) {
              return {
                ...m,
                remitenteNombre: otroNombreReal,
                remitenteRol: otroRolReal ?? m.remitenteRol,
              };
            }
            return m;
          });

        return deduplicar([...base, ...extras]);
      });
      setCargando(false);
      return true;
    } catch (e) {
      if (esAvisoChatPendiente(e)) {
        setError(null);
        setAvisoPendiente(true);
      } else if (opciones?.silencioso !== true) {
        setError(mensajeDeError(e));
      }
      setCargando(false);
      return false;
    }
  }, [servicioId, user?.id]);

  // Carga inicial y suscripción al canal WebSocket
  useEffect(() => {
    let cancelado = false;
    // Con el aviso pendiente no se pide el historial ni se abre el canal; al aceptar, este efecto se vuelve a ejecutar.
    if (avisoPendiente) return;

    const iniciarCanal = async () => {
      const rolOpuestoLabel = user?.role === 'conductor' ? 'Cliente' : 'Conductor';
      const otroNombre = estadoRef.current?.otroParticipante?.nombre ?? rolOpuestoLabel;
      const canal = await abrirCanalChat(
        servicioId,
        {
          onNuevoMensaje: (nuevo) => {
            if (cancelado) return;

            const esMio = nuevo.remitenteId === user?.id;
            const nombreOtro =
              estadoRef.current?.otroParticipante?.nombre ??
              (user?.role === 'conductor' ? 'Cliente' : 'Conductor');
            const rolOtro =
              estadoRef.current?.otroParticipante?.rol ??
              (user?.role === 'conductor' ? 'cliente' : 'conductor');

            const nuevoNormalizado: MensajeUI = {
              ...nuevo,
              remitenteNombre: esMio
                ? 'Tú'
                : nuevo.remitenteNombre && nuevo.remitenteNombre !== 'Participante'
                  ? nuevo.remitenteNombre
                  : nombreOtro,
              remitenteRol: esMio
                ? ((user?.role as 'cliente' | 'conductor') ?? 'cliente')
                : rolOtro,
            };

            setMensajes((prev) => {
              // 1. Si ya existe exactamente el mismo id, actualizarlo
              if (prev.some((m) => m.id === nuevoNormalizado.id)) {
                return prev.map((m) =>
                  m.id === nuevoNormalizado.id ? { ...m, ...nuevoNormalizado } : m,
                );
              }

              // 2. Si es un mensaje propio, reconciliar con el mensaje optimista temporal
              if (esMio) {
                const indiceTemp = prev.findIndex(
                  (m) =>
                    m.id.startsWith('temp-') &&
                    m.contenido.trim() === nuevoNormalizado.contenido.trim(),
                );
                if (indiceTemp !== -1) {
                  const copia = [...prev];
                  copia[indiceTemp] = {
                    ...nuevoNormalizado,
                    remitenteNombre: 'Tú',
                    remitenteRol: (user?.role as 'cliente' | 'conductor') ?? 'cliente',
                    estadoEnvio: 'enviado',
                  };
                  return deduplicar(copia);
                }
              }

              // 3. Mensaje nuevo sin temporal previo
              return deduplicar([...prev, nuevoNormalizado]);
            });

            // Si el mensaje es de la otra persona y la pantalla tiene el foco activo, marcar como leído en vivo
            if (!esMio && enFocoRef.current) {
              void marcarLeidosRemotos();
            }
          },
          onMensajeActualizado: (actualizado) => {
            if (cancelado) return;
            setMensajes((prev) =>
              prev.map((m) =>
                m.id === actualizado.id
                  ? { ...m, leidoAt: actualizado.leidoAt ?? m.leidoAt }
                  : m,
              ),
            );
          },
        },
        otroNombre,
      );

      if (cancelado) {
        canal.cerrar();
      } else {
        canalRef.current = canal;
      }
    };

    // Primero el historial: si el servidor pide el aviso, el canal en tiempo real ni se abre (HU45, RF-07.4).
    // Tras abrir el canal se recarga una vez para no perder un mensaje llegado entre la carga y la suscripción.
    const timerCarga = setTimeout(() => {
      void (async () => {
        if (!(await cargar()) || cancelado) return;
        await iniciarCanal();
        if (!cancelado) void cargar({ silencioso: true });
      })();
    }, 0);
    const desuscribirRenovacion = alRenovarSesion((nuevoToken) => {
      canalRef.current?.renovarToken(nuevoToken);
    });

    return () => {
      cancelado = true;
      clearTimeout(timerCarga);
      desuscribirRenovacion();
      canalRef.current?.cerrar();
    };
  }, [servicioId, cargar, marcarLeidosRemotos, avisoPendiente, user?.id, user?.role]);

  const enviarMensaje = useCallback(
    async (contenido: string) => {
      const texto = contenido.trim();
      if (!texto || enviando) return;

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const msgOptimista: MensajeUI = {
        id: tempId,
        servicioId,
        remitenteId: user?.id ?? '',
        remitenteNombre: 'Tú',
        remitenteRol: (user?.role as 'cliente' | 'conductor') ?? 'cliente',
        contenido: texto,
        leidoAt: null,
        createdAt: new Date().toISOString(),
        estadoEnvio: 'enviando',
      };

      setMensajes((prev) => deduplicar([...prev, msgOptimista]));
      setEnviando(true);

      try {
        const guardado = await chatApi.enviarMensaje(servicioId, texto);
        setMensajes((prev) => {
          // Si Realtime ya insertó este mensaje (guardado.id ya está en prev)
          const yaExisteGuardado = prev.some((m) => m.id === guardado.id);
          if (yaExisteGuardado) {
            // Limpiar el mensaje temporal
            return deduplicar(prev.filter((m) => m.id !== tempId));
          }
          // Si Realtime aún no ha llegado, reemplazar tempId por el mensaje guardado
          return deduplicar(
            prev.map((m) =>
              m.id === tempId ? { ...guardado, estadoEnvio: 'enviado' } : m,
            ),
          );
        });
      } catch (err) {
        if (esAvisoChatPendiente(err)) {
          // Cambió la versión del aviso con el chat abierto: no queda un mensaje «fallido»; el texto vuelve a la caja.
          setMensajes((prev) => prev.filter((m) => m.id !== tempId));
          setAvisoPendiente(true);
          throw err;
        }
        setMensajes((prev) =>
          prev.map((m) =>
            m.id === tempId ? { ...m, estadoEnvio: 'fallido' } : m,
          ),
        );
        throw err;
      } finally {
        setEnviando(false);
      }
    },
    [servicioId, user, enviando],
  );

  // «Reintentar» de la pantalla de error: sin parámetros, para poder pasarse tal cual como `onPress`.
  const recargar = useCallback(() => {
    void cargar();
  }, [cargar]);

  // El servidor confirmó la aceptación: el efecto de carga se ejecuta de nuevo y el chat se habilita.
  const alAceptarAviso = useCallback(() => {
    setCargando(true);
    setAvisoPendiente(false);
  }, []);

  return {
    cargando,
    error,
    estadoChat,
    mensajes,
    enviando,
    enviarMensaje,
    recargar,
    avisoPendiente,
    alAceptarAviso,
  };
}
