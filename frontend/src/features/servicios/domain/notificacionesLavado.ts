import type { DatosNotificacionLavado } from '../presentation/BannerNotificacionLavado';

export interface NotificacionLavadoItem extends DatosNotificacionLavado {
  leida: boolean;
  creadoAt: string;
}

export function evaluarTransicionServicio(
  previo: string | undefined,
  actual: string,
  servicioId: string,
): Omit<DatosNotificacionLavado, 'id'> | null {
  if (!previo || previo === actual) return null;

  if (actual === 'lavado_en_proceso' && previo !== 'lavado_en_proceso') {
    return {
      servicioId,
      tipo: 'lavado_iniciado',
      titulo: '¡Lavado en proceso!',
      texto: 'El conductor ha iniciado el lavado de tu vehículo y ha compartido fotos del avance.',
      ruta: `/servicios/${encodeURIComponent(servicioId)}`,
    };
  }

  if (actual === 'lavado_terminado' && previo !== 'lavado_terminado') {
    return {
      servicioId,
      tipo: 'lavado_terminado',
      titulo: '¡Lavado completado!',
      texto: 'El lavado de tu vehículo ha finalizado. Revisa las fotografías finales del resultado.',
      ruta: `/servicios/${encodeURIComponent(servicioId)}`,
    };
  }

  return null;
}

export function evaluarInicializacionServicios(
  activos: { id: string; estado: string }[],
  locales: NotificacionLavadoItem[],
): Omit<DatosNotificacionLavado, 'id'>[] {
  const avisos: Omit<DatosNotificacionLavado, 'id'>[] = [];

  for (const s of activos) {
    if (s.estado === 'lavado_en_proceso') {
      const yaRegistrada = locales.some(
        (n) => n.servicioId === s.id && n.tipo === 'lavado_iniciado',
      );
      if (!yaRegistrada) {
        avisos.push({
          servicioId: s.id,
          tipo: 'lavado_iniciado',
          titulo: '¡Lavado en proceso!',
          texto: 'El conductor ha iniciado el lavado de tu vehículo y ha compartido fotos del avance.',
          ruta: `/servicios/${encodeURIComponent(s.id)}`,
        });
      }
    } else if (s.estado === 'lavado_terminado') {
      const yaRegistrada = locales.some(
        (n) => n.servicioId === s.id && n.tipo === 'lavado_terminado',
      );
      if (!yaRegistrada) {
        avisos.push({
          servicioId: s.id,
          tipo: 'lavado_terminado',
          titulo: '¡Lavado completado!',
          texto: 'El lavado de tu vehículo ha finalizado. Revisa las fotografías finales del resultado.',
          ruta: `/servicios/${encodeURIComponent(s.id)}`,
        });
      }
    }
  }

  return avisos;
}
