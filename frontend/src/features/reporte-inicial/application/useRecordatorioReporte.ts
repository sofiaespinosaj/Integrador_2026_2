import { useEffect } from 'react';
import { Alert } from 'react-native';
import { reporteApi } from '../infrastructure/reporteApi';
import { iniciarRecordatorio } from './recordatorio';

// HU15 · T38 · RH15-36, RH15-37 — Recordatorio al cliente cada 10 minutos con la app abierta, mientras haya un reporte esperando su respuesta. Se activa solo con
// pendientes y se detiene al responder (el servidor lo dice), al salir de la pantalla o cuando deja de haber pendientes. `onVer` abre el reporte del servicio más
// antiguo en espera. Sin push y sin reloj del teléfono (ver recordatorio.ts).
export function useRecordatorioReporte(activo: boolean, onVer: (servicioId: string) => void): void {
  useEffect(() => {
    if (!activo) return undefined;
    return iniciarRecordatorio({
      hayPendiente: async () => (await reporteApi.pendientes()).length > 0,
      alRecordar: () => {
        void reporteApi
          .pendientes()
          .then((lista) => {
            const primero = lista[0];
            if (!primero) return;
            Alert.alert('Reporte por revisar', 'Tu conductor te envió el reporte del estado de tu vehículo. Revísalo y responde.', [
              { text: 'Más tarde', style: 'cancel' },
              { text: 'Ver reporte', onPress: () => onVer(primero.servicioId) },
            ]);
          })
          .catch(() => undefined);
      },
    });
  }, [activo, onVer]);
}
