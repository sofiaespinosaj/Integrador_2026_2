import { describe, expect, it, vi } from 'vitest';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { modeloTarjetaActiva } from './tarjetaActiva';

const servicio = (estado = 'en_camino_lavadero'): ServicioDetalle => ({
  id: 's1',
  estado,
  tipoLavado: { id: 't1', nombre: 'Estándar' },
  precio: 45000,
  vehiculo: { id: 'v1', placa: 'abc123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'Cra 1 # 2-3',
  fechaHoraRecogida: '2026-10-08T15:00:00Z',
  indicacionesAcceso: null,
  creadoAt: '2026-10-07T12:00:00Z',
  acciones: { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null },
});

describe('modeloTarjetaActiva', () => {
  it('sin ningún extra: conductor, ETA y rastreo no existen (sin huecos)', () => {
    const m = modeloTarjetaActiva(servicio());
    expect(m.conductor).toBeNull();
    expect(m.etaTexto).toBeNull();
    expect(m.rastreo).toBeNull();
    expect(m.verActivos).toBeNull();
  });

  it('trae el estado en español, el tipo, el vehículo y la hora reales', () => {
    const m = modeloTarjetaActiva(servicio());
    expect(m.estadoTexto).toBe('En camino al lavadero');
    expect(m.tipoLavado).toBe('Estándar');
    expect(m.vehiculo).toContain('RENAULT LOGAN');
    expect(m.fechaHora).not.toMatch(/undefined|null|NaN/);
  });

  describe('barra de progreso', () => {
    it('estado válido: paso y fracción', () => {
      expect(modeloTarjetaActiva(servicio('solicitado')).progreso?.texto).toBe('Paso 1 de 10');
    });
    it.each(['cancelado', 'servicio_finalizado', 'raro'])('%s: sin barra', (estado) => {
      expect(modeloTarjetaActiva(servicio(estado)).progreso).toBeNull();
    });
  });

  describe('conductor', () => {
    it('con nombre y foto', () => {
      const m = modeloTarjetaActiva(servicio(), { conductor: { nombre: ' Carlos Ruiz ', fotoUrl: 'https://x/f.png' } });
      expect(m.conductor).toEqual({ nombre: 'Carlos Ruiz', fotoUrl: 'https://x/f.png', iniciales: 'C' });
    });
    it('con nombre y sin foto: iniciales', () => {
      const m = modeloTarjetaActiva(servicio(), { conductor: { nombre: 'Ana' } });
      expect(m.conductor).toEqual({ nombre: 'Ana', fotoUrl: null, iniciales: 'A' });
    });
    it.each([undefined, null, { nombre: '' }, { nombre: '   ' }])('sin nombre utilizable (%j): no hay conductor', (c) => {
      expect(modeloTarjetaActiva(servicio(), { conductor: c as never }).conductor).toBeNull();
    });
    it('descarta cualquier campo extra (cédula, teléfono, calificación…)', () => {
      const intruso = { nombre: 'Ana', cedula: '123', telefono: '300', calificacion: 4.9, licencia: 'X' };
      const m = modeloTarjetaActiva(servicio(), { conductor: intruso as never });
      expect(Object.keys(m.conductor ?? {}).sort()).toEqual(['fotoUrl', 'iniciales', 'nombre']);
      expect(JSON.stringify(m.conductor)).not.toMatch(/123|300|4\.9|licencia/);
    });
  });

  describe('ETA', () => {
    it.each([
      [15, 'Llega en 15 min'],
      [0, 'Llega en 0 min'],
      [7.6, 'Llega en 8 min'],
    ])('válido %j', (eta, texto) => {
      expect(modeloTarjetaActiva(servicio(), { eta }).etaTexto).toBe(texto);
    });
    it.each([undefined, null, -1, Number.NaN, Infinity])('inválido o ausente (%j): no se muestra', (eta) => {
      expect(modeloTarjetaActiva(servicio(), { eta: eta as never }).etaTexto).toBeNull();
    });
  });

  describe('rastreo en vivo', () => {
    it('con acción: existe y es esa acción', () => {
      const onPress = vi.fn();
      const m = modeloTarjetaActiva(servicio(), { rastreo: { onPress } });
      m.rastreo?.onPress();
      expect(onPress).toHaveBeenCalledOnce();
    });
    it.each([undefined, null, {}, { onPress: 'no' }])('sin acción (%j): no hay botón', (rastreo) => {
      expect(modeloTarjetaActiva(servicio(), { rastreo: rastreo as never }).rastreo).toBeNull();
    });
  });

  it('«Ver los N servicios activos» con más de uno', () => {
    expect(modeloTarjetaActiva(servicio(), {}, 3).verActivos).toBe('Ver los 3 servicios activos');
    expect(modeloTarjetaActiva(servicio(), {}, 1).verActivos).toBeNull();
  });
});
