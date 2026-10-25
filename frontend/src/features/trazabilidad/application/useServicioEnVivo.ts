import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { alRenovarSesion } from '@/core/api/client';
import type { Conexion } from '../domain/tipos';
import { abrirCanalServicio, type FabricaCanal } from '../infrastructure/canalServicio';
import { crearControlEnVivo } from './controlEnVivo';

const INTERVALO_RESPALDO_MS = 15_000;

// Mantiene la pantalla al día: canal en vivo mientras la pantalla está enfocada y la app en primer plano, y respaldo
// por la API cada 15 s si el canal se cae. Al desenfocar o desmontar no queda canal, temporizador ni oyente.
// Devuelve el estado real de la conexión (para el indicador). `fabrica` y el intervalo existen para las pruebas.
export function useServicioEnVivo(
  // null = no hay nada que seguir (por ejemplo, Inicio sin servicio activo): no se abre ningún canal.
  servicioId: string | null,
  recargar: () => void | Promise<void>,
  fabrica: FabricaCanal = abrirCanalServicio,
  intervaloRespaldoMs: number = INTERVALO_RESPALDO_MS,
): Conexion {
  const [conexion, setConexion] = useState<Conexion>('conectando');
  // Siempre la última `recargar`, sin reiniciar el canal cada vez que cambia su identidad.
  const ultimaRecarga = useRef(recargar);
  useEffect(() => {
    ultimaRecarga.current = recargar;
  }, [recargar]);

  useFocusEffect(
    useCallback(() => {
      if (!servicioId) return undefined;
      const control = crearControlEnVivo({
        servicioId,
        recargar: () => ultimaRecarga.current(),
        fabrica,
        intervaloRespaldoMs,
        alCambiarConexion: setConexion,
        estadoApp: () => AppState.currentState ?? 'unknown',
        escucharEstadoApp: (callback) => {
          const suscripcion = AppState.addEventListener('change', callback);
          return () => suscripcion.remove();
        },
        escucharRenovacionSesion: alRenovarSesion,
      });
      control.iniciar();
      return () => {
        control.detener();
        setConexion('conectando');
      };
    }, [servicioId, fabrica, intervaloRespaldoMs]),
  );

  return conexion;
}
