import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { notificacionesCliente, notificacionesConductor, type NotificacionReporte } from '../domain/notificaciones';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 — Las notificaciones del reporte para la pantalla «Notificaciones»: el cliente ve los reportes que le enviaron y no respondió; el conductor, las respuestas en las
// que el cliente no aceptó. Se consultan al recuperar el foco. Solo LEE; un fallo deja la lista vacía (no molesta con un error).
export function useNotificacionesReporte(esConductor: boolean): { notificaciones: NotificacionReporte[]; recargar: () => Promise<void> } {
  const [notificaciones, setNotificaciones] = useState<NotificacionReporte[]>([]);

  const recargar = useCallback(async () => {
    try {
      setNotificaciones(esConductor ? notificacionesConductor(await reporteApi.avisos()) : notificacionesCliente(await reporteApi.pendientes()));
    } catch {
      setNotificaciones([]);
    }
  }, [esConductor]);

  useFocusEffect(
    useCallback(() => {
      void recargar();
    }, [recargar]),
  );

  return { notificaciones, recargar };
}
