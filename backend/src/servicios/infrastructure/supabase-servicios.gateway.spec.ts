import { InternalServerErrorException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { SupabaseServiciosGateway } from './supabase-servicios.gateway.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// Cadena de consulta simulada: from → select → eq → order, que devuelve la respuesta.
function consultaSimulada(respuesta: { data: unknown; error: unknown }) {
  const order = vi.fn().mockResolvedValue(respuesta);
  const eq = vi.fn().mockReturnValue({ order });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  vi.mocked(createClient).mockReturnValue({ from } as never);
  return { from, select, eq, order };
}

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'sb_publishable_test'),
} as unknown as ConfigService;

describe('SupabaseServiciosGateway.getTiposLavado', () => {
  const gateway = new SupabaseServiciosGateway(config);

  beforeEach(() => vi.clearAllMocks());

  it('usa el token del usuario, no una llave de servicio', async () => {
    consultaSimulada({ data: [], error: null });
    await gateway.getTiposLavado('token-del-cliente');
    expect(createClient).toHaveBeenCalledWith(
      'https://x.supabase.test',
      'sb_publishable_test',
      expect.objectContaining({ global: { headers: { Authorization: 'Bearer token-del-cliente' } } }),
    );
  });

  it('pide solo columnas explícitas, solo activos y de menor a mayor precio', async () => {
    const q = consultaSimulada({ data: [], error: null });
    await gateway.getTiposLavado('t');
    expect(q.from).toHaveBeenCalledWith('tipos_lavado');
    expect(q.select).toHaveBeenCalledWith('id, nombre, descripcion, precio_base, lavadero_id, duracion_minutos');
    expect(q.eq).toHaveBeenCalledWith('activo', true);
    expect(q.order).toHaveBeenCalledWith('precio_base', { ascending: true });
  });

  it('mapea precio_base a precioBase como número', async () => {
    consultaSimulada({
      data: [
        { id: 'a', nombre: 'Estándar', descripcion: 'texto', precio_base: 45000, duracion_minutos: 40 },
        { id: 'b', nombre: '10/10', descripcion: null, precio_base: '90000.00', duracion_minutos: 60 },
      ],
      error: null,
    });
    expect(await gateway.getTiposLavado('t')).toEqual([
      { id: 'a', nombre: 'Estándar', descripcion: 'texto', precioBase: 45000, duracionMinutos: 40 },
      { id: 'b', nombre: '10/10', descripcion: null, precioBase: 90000, duracionMinutos: 60 },
    ]);
  });

  it('devuelve una lista vacía si no hay tipos activos', async () => {
    consultaSimulada({ data: [], error: null });
    expect(await gateway.getTiposLavado('t')).toEqual([]);
  });

  it('ante un error lanza un mensaje fijo sin el detalle de la base', async () => {
    consultaSimulada({ data: null, error: { code: '42501', message: 'permission denied for table tipos_lavado' } });
    const promesa = gateway.getTiposLavado('t');
    await expect(promesa).rejects.toBeInstanceOf(InternalServerErrorException);
    await expect(promesa).rejects.toThrow('No pudimos cargar los tipos de lavado. Intenta de nuevo');
    await expect(promesa).rejects.not.toThrow(/permission denied|tipos_lavado\b.*table/);
  });
});
