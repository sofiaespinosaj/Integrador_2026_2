import { describe, expect, it } from 'vitest';
import {
  evaluarInicializacionServicios,
  evaluarTransicionServicio,
  type NotificacionLavadoItem,
} from './notificacionesLavado';

describe('notificacionesLavado domain (HU17)', () => {
  describe('evaluarTransicionServicio', () => {
    it('transición de en_lavadero a lavado_en_proceso genera aviso de lavado_iniciado', () => {
      const aviso = evaluarTransicionServicio('en_lavadero', 'lavado_en_proceso', 'srv-100');
      expect(aviso).not.toBeNull();
      expect(aviso?.tipo).toBe('lavado_iniciado');
      expect(aviso?.titulo).toBe('¡Lavado en proceso!');
      expect(aviso?.ruta).toBe('/servicios/srv-100');
    });

    it('transición de lavado_en_proceso a lavado_terminado genera aviso de lavado_terminado', () => {
      const aviso = evaluarTransicionServicio('lavado_en_proceso', 'lavado_terminado', 'srv-100');
      expect(aviso).not.toBeNull();
      expect(aviso?.tipo).toBe('lavado_terminado');
      expect(aviso?.titulo).toBe('¡Lavado completado!');
      expect(aviso?.ruta).toBe('/servicios/srv-100');
    });

    it('no genera avisos si el estado no cambió (deduplicación)', () => {
      const aviso = evaluarTransicionServicio('lavado_en_proceso', 'lavado_en_proceso', 'srv-100');
      expect(aviso).toBeNull();
    });

    it('no genera avisos para estados no relacionados con el lavado', () => {
      const aviso = evaluarTransicionServicio('solicitado', 'conductor_asignado', 'srv-100');
      expect(aviso).toBeNull();
    });

    it('no genera aviso si el estado previo es undefined', () => {
      const aviso = evaluarTransicionServicio(undefined, 'lavado_en_proceso', 'srv-100');
      expect(aviso).toBeNull();
    });
  });

  describe('evaluarInicializacionServicios (Arranque en frío)', () => {
    it('genera aviso para servicio en lavado_en_proceso si no existe notificación previa', () => {
      const activos = [{ id: 'srv-1', estado: 'lavado_en_proceso' }];
      const locales: NotificacionLavadoItem[] = [];

      const avisos = evaluarInicializacionServicios(activos, locales);
      expect(avisos).toHaveLength(1);
      expect(avisos[0].tipo).toBe('lavado_iniciado');
      expect(avisos[0].servicioId).toBe('srv-1');
    });

    it('no genera duplicados si ya existe notificación previa local para el servicio y tipo', () => {
      const activos = [{ id: 'srv-1', estado: 'lavado_en_proceso' }];
      const locales: NotificacionLavadoItem[] = [
        {
          id: 'n1',
          servicioId: 'srv-1',
          tipo: 'lavado_iniciado',
          titulo: '¡Lavado en proceso!',
          texto: '...',
          ruta: '/servicios/srv-1',
          leida: false,
          creadoAt: '2026-10-20T10:00:00Z',
        },
      ];

      const avisos = evaluarInicializacionServicios(activos, locales);
      expect(avisos).toHaveLength(0);
    });

    it('genera aviso para servicio en lavado_terminado si no existe notificación previa', () => {
      const activos = [{ id: 'srv-2', estado: 'lavado_terminado' }];
      const locales: NotificacionLavadoItem[] = [];

      const avisos = evaluarInicializacionServicios(activos, locales);
      expect(avisos).toHaveLength(1);
      expect(avisos[0].tipo).toBe('lavado_terminado');
      expect(avisos[0].servicioId).toBe('srv-2');
    });

    it('ignora servicios en estados previos al lavado', () => {
      const activos = [
        { id: 'srv-3', estado: 'solicitado' },
        { id: 'srv-4', estado: 'en_camino_lavadero' },
      ];
      const locales: NotificacionLavadoItem[] = [];

      const avisos = evaluarInicializacionServicios(activos, locales);
      expect(avisos).toHaveLength(0);
    });
  });
});
