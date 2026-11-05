import { describe, expect, it } from 'vitest';
import { obtenerLiquidacionServicio, PORCENTAJE_CONDUCTOR_DEFAULT } from './conductor-liquidacion';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';

describe('conductor-liquidacion (HU22)', () => {
  const servicioBase: ServicioActivoConductorDetalle = {
    id: 'svc-1',
    cliente_id: 'cli-1',
    vehiculo_id: 'veh-1',
    tipo_lavado_id: 'lav-tipo-1',
    lavadero_id: 'lav-1',
    estado: 'en_camino_regreso',
    direccion_recogida: 'Cra 23 # 45-12',
    latitud_recogida: 5.0689,
    longitud_recogida: -75.5173,
    direccion_entrega: 'Cra 23 # 45-12',
    latitud_entrega: 5.0689,
    longitud_entrega: -75.5173,
    fecha_hora_recogida: '2026-11-04T12:00:00Z',
    created_at: '2026-11-04T10:00:00Z',
    precio: 32000,
  };

  it('proyecta 25% con estado pendiente si el servicio no tiene liquidaciones_servicio registrada', () => {
    const res = obtenerLiquidacionServicio(servicioBase);
    expect(res.precioTotal).toBe(32000);
    expect(res.porcentaje).toBe(PORCENTAJE_CONDUCTOR_DEFAULT);
    expect(res.gananciaMonto).toBe(8000);
    expect(res.estadoPago).toBe('pendiente');
    expect(res.esRealDb).toBe(false);
  });

  it('toma los valores exactos de la base de datos si liquidaciones_servicio está presente como objeto', () => {
    const servicioConLiq: ServicioActivoConductorDetalle = {
      ...servicioBase,
      liquidaciones_servicio: {
        monto_total: 40000,
        porcentaje_conductor: 25,
        monto_neto_conductor: 10000,
        estado_pago_conductor: 'liquidado',
      },
    };

    const res = obtenerLiquidacionServicio(servicioConLiq);
    expect(res.precioTotal).toBe(40000);
    expect(res.porcentaje).toBe(25);
    expect(res.gananciaMonto).toBe(10000);
    expect(res.estadoPago).toBe('liquidado');
    expect(res.esRealDb).toBe(true);
  });

  it('soporta liquidaciones_servicio cuando PostgREST retorna un array', () => {
    const servicioConLiqArray: ServicioActivoConductorDetalle = {
      ...servicioBase,
      liquidaciones_servicio: [
        {
          monto_total: 48000,
          porcentaje_conductor: 25,
          monto_neto_conductor: 12000,
          estado_pago_conductor: 'pendiente',
        },
      ],
    };

    const res = obtenerLiquidacionServicio(servicioConLiqArray);
    expect(res.precioTotal).toBe(48000);
    expect(res.porcentaje).toBe(25);
    expect(res.gananciaMonto).toBe(12000);
    expect(res.estadoPago).toBe('pendiente');
    expect(res.esRealDb).toBe(true);
  });

  it('maneja de forma segura servicios sin precio o con precio en 0', () => {
    const servicioSinPrecio: ServicioActivoConductorDetalle = {
      ...servicioBase,
      precio: undefined,
    };

    const res = obtenerLiquidacionServicio(servicioSinPrecio);
    expect(res.precioTotal).toBe(0);
    expect(res.gananciaMonto).toBe(0);
    expect(res.esRealDb).toBe(false);
  });
});
