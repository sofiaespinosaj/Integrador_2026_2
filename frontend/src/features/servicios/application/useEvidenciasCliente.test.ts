import { describe, expect, it, vi } from 'vitest';
import type { EvidenciaLavadoCliente } from '../infrastructure/evidencias.api';
import {
  crearCargadorEvidencias,
  estadoInicialEvidencias,
  tieneEvidenciasVisibles,
  type EstadoEvidencias,
} from './useEvidenciasCliente';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
  },
  mensajeDeError: (e: any) => (e instanceof Error ? e.message : 'Error inesperado'),
}));

function diferida<T>() {
  let resolver!: (v: T) => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}

function armar(obtener: (servicioId: string) => Promise<EvidenciaLavadoCliente[]>) {
  const estados: EstadoEvidencias[] = [];
  const cargador = crearCargadorEvidencias(obtener, (e) => estados.push(e));
  return { cargador, estados, ultimo: () => estados[estados.length - 1] ?? estadoInicialEvidencias };
}

describe('useEvidenciasCliente & tieneEvidenciasVisibles (HU17)', () => {
  describe('tieneEvidenciasVisibles', () => {
    it('retorna false para estados previos al lavado', () => {
      expect(tieneEvidenciasVisibles('solicitado')).toBe(false);
      expect(tieneEvidenciasVisibles('conductor_asignado')).toBe(false);
      expect(tieneEvidenciasVisibles('en_camino_recogida')).toBe(false);
      expect(tieneEvidenciasVisibles('inspeccion_inicial')).toBe(false);
      expect(tieneEvidenciasVisibles('en_camino_lavadero')).toBe(false);
      expect(tieneEvidenciasVisibles('en_lavadero')).toBe(false);
      expect(tieneEvidenciasVisibles(null)).toBe(false);
      expect(tieneEvidenciasVisibles(undefined)).toBe(false);
    });

    it('retorna true para lavado_en_proceso, lavado_terminado y estados posteriores', () => {
      expect(tieneEvidenciasVisibles('lavado_en_proceso')).toBe(true);
      expect(tieneEvidenciasVisibles('lavado_terminado')).toBe(true);
      expect(tieneEvidenciasVisibles('en_camino_regreso')).toBe(true);
      expect(tieneEvidenciasVisibles('vehiculo_entregado')).toBe(true);
      expect(tieneEvidenciasVisibles('servicio_finalizado')).toBe(true);
    });
  });

  describe('crearCargadorEvidencias (Protección contra condiciones de carrera)', () => {
    const ev1: EvidenciaLavadoCliente = {
      id: 'e1',
      servicioId: 'srv-1',
      tipo: 'foto',
      nota: 'Jabón',
    };
    const ev2: EvidenciaLavadoCliente = {
      id: 'e2',
      servicioId: 'srv-1',
      tipo: 'video',
      nota: 'Enjuague',
    };
    const evServicio2: EvidenciaLavadoCliente = {
      id: 'e3',
      servicioId: 'srv-2',
      tipo: 'foto',
      nota: 'Vehículo 2',
    };

    it('carga las evidencias y finaliza el estado cargando', async () => {
      const { cargador, ultimo } = armar(async () => [ev1]);
      await cargador.recargar('srv-1');
      expect(ultimo()).toEqual({ cargando: false, evidencias: [ev1], error: null });
    });

    it('maneja errores en la consulta y actualiza el estado', async () => {
      const { cargador, ultimo } = armar(async () => Promise.reject(new Error('Fallo de red')));
      await cargador.recargar('srv-1');
      expect(ultimo().cargando).toBe(false);
      expect(ultimo().error).toBe('Fallo de red');
      expect(ultimo().evidencias).toEqual([]);
    });

    it('respuestas fuera de orden: una respuesta vieja que llega tarde se descarta', async () => {
      const primera = diferida<EvidenciaLavadoCliente[]>();
      const segunda = diferida<EvidenciaLavadoCliente[]>();

      const llamadas = [primera, segunda];
      const { cargador, ultimo } = armar(() => llamadas.shift()!.promesa);

      // Lanzamos la primera solicitud (lenta)
      const p1 = cargador.recargar('srv-1');
      // Lanzamos la segunda solicitud (rápida)
      const p2 = cargador.recargar('srv-1');

      // La segunda solicitud resuelve primero con ev2
      segunda.resolver([ev2]);
      await p2;
      expect(ultimo().evidencias).toEqual([ev2]);

      // La primera solicitud resuelve después con ev1 (datos obsoletos)
      primera.resolver([ev1]);
      await p1;

      // Debe mantenerse ev2 y descartarse la respuesta vieja de ev1
      expect(ultimo().evidencias).toEqual([ev2]);
    });

    it('cambio de servicio: una respuesta pendiente del servicio anterior no sobreescribe al nuevo', async () => {
      const peticionServicio1 = diferida<EvidenciaLavadoCliente[]>();
      const peticionServicio2 = diferida<EvidenciaLavadoCliente[]>();

      const { cargador, ultimo } = armar((id) =>
        id === 'srv-1' ? peticionServicio1.promesa : peticionServicio2.promesa,
      );

      // Se consulta srv-1
      const p1 = cargador.recargar('srv-1');

      // El usuario cambia a srv-2
      const p2 = cargador.recargar('srv-2');
      peticionServicio2.resolver([evServicio2]);
      await p2;
      expect(ultimo().evidencias).toEqual([evServicio2]);

      // Llega la respuesta atrasada de srv-1
      peticionServicio1.resolver([ev1]);
      await p1;

      // Debe permanecer srv-2, nunca los datos del servicio previo
      expect(ultimo().evidencias).toEqual([evServicio2]);
    });

    it('reiniciar restablece el estado inicial e invalida solicitudes en curso', async () => {
      const peticion = diferida<EvidenciaLavadoCliente[]>();
      const { cargador, ultimo } = armar(() => peticion.promesa);

      const p = cargador.recargar('srv-1');
      cargador.reiniciar();
      expect(ultimo()).toEqual(estadoInicialEvidencias);

      peticion.resolver([ev1]);
      await p;
      // No debe emitir ev1 tras haber sido reiniciado
      expect(ultimo()).toEqual(estadoInicialEvidencias);
    });
  });
});
