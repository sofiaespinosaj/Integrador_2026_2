import { describe, it, expect } from 'vitest';
import { parsearRecordatorio } from './recordatorio';

describe('parsearRecordatorio (HU39)', () => {
  it('retorna null ante payload nulo o no objeto', () => {
    expect(parsearRecordatorio(null)).toBeNull();
    expect(parsearRecordatorio(undefined)).toBeNull();
    expect(parsearRecordatorio('cadena')).toBeNull();
  });

  it('retorna null si falta el id', () => {
    expect(parsearRecordatorio({ titulo: 'Prueba' })).toBeNull();
  });

  it('mapea correctamente los campos desde el esquema de base de datos snake_case', () => {
    const raw = {
      id: 'rec-123',
      cliente_id: 'cli-456',
      user_id: 'usr-789',
      ultimo_servicio_id: 'svc-001',
      dias_promedio: 14,
      dias_desde_ultimo_lavado: 15,
      clima_descripcion: 'Soleado y despejado',
      titulo: '☀️ ¡Día perfecto para lavar tu vehículo!',
      mensaje: 'Han pasado 15 días y el clima estará soleado.',
      ruta: '/reservar-lavado',
      leida: false,
      enviado_email: true,
      created_at: '2026-10-28T12:00:00Z',
    };

    const res = parsearRecordatorio(raw);

    expect(res).not.toBeNull();
    expect(res?.id).toBe('rec-123');
    expect(res?.clienteId).toBe('cli-456');
    expect(res?.userId).toBe('usr-789');
    expect(res?.diasPromedio).toBe(14);
    expect(res?.diasDesdeUltimoLavado).toBe(15);
    expect(res?.climaDescripcion).toBe('Soleado y despejado');
    expect(res?.ruta).toBe('/reservar-lavado');
    expect(res?.leida).toBe(false);
  });
});

