import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { SupabaseServiciosRepositorio } from './supabase-servicios.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// Consulta encadenable simulada: registra cada llamada; maybeSingle() cierra la consulta.
function consulta(resultado: { data?: unknown; error?: unknown }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const metodo of ['update', 'select', 'eq', 'gte']) {
    cadena[metodo] = (...args: unknown[]) => {
      llamadas.push([metodo, args]);
      return cadena;
    };
  }
  cadena.maybeSingle = (...args: unknown[]) => {
    llamadas.push(['maybeSingle', args]);
    return Promise.resolve({ data: null, error: null, ...resultado });
  };
  const llamadasDe = (metodo: string) => llamadas.filter(([m]) => m === metodo).map(([, a]) => a);
  return { cadena, llamadasDe };
}

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'service-role-de-prueba'),
} as unknown as ConfigService;

function crear(resultado: Parameters<typeof consulta>[0]) {
  const q = consulta(resultado);
  const from = vi.fn(() => q.cadena);
  vi.mocked(createClient).mockReturnValue({ from } as never);
  return { repo: new SupabaseServiciosRepositorio(config), q, from };
}

const FILA = {
  id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
  estado: 'solicitado',
  cliente_id: 'cli-1',
  vehiculo_id: 'ea284f73-559e-4e84-9b32-32666d0a1d96',
  tipo_lavado_id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503',
  fecha_hora_recogida: '2026-10-08T20:30:00+00:00',
  direccion_recogida: 'cra 5 # 8 -22',
  indicaciones_acceso: 'En portería',
  precio: 60000,
  created_at: '2026-10-05T01:24:32.250579+00:00',
  tipos_lavado: { nombre: 'Lavado Premium' },
  vehiculos: { placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
};

const LIMITE = new Date('2026-10-06T21:10:00.000Z');
const base = { id: FILA.id, clienteId: 'cli-1', limiteEdicion: LIMITE };

describe('SupabaseServiciosRepositorio · actualizar', () => {
  beforeEach(() => vi.clearAllMocks());

  it('el WHERE comprueba el servicio, el cliente, el estado «solicitado» y el plazo en el mismo UPDATE', async () => {
    const { repo, q, from } = crear({ data: FILA });
    const detalle = await repo.actualizar({ ...base, cambios: { indicacionesAcceso: 'Timbre 2' } });

    expect(from).toHaveBeenCalledWith('servicios');
    expect(q.llamadasDe('eq')).toEqual([
      ['id', FILA.id],
      ['cliente_id', 'cli-1'],
      ['estado', 'solicitado'],
    ]);
    expect(q.llamadasDe('gte')).toEqual([['fecha_hora_recogida', '2026-10-06T21:10:00.000Z']]);
    expect(detalle?.id).toBe(FILA.id);
    expect(detalle?.precio).toBe(60000);
  });

  it('devuelve el detalle sin coordenadas', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.actualizar({ ...base, cambios: { indicacionesAcceso: 'x' } });
    expect(q.llamadasDe('select')[0][0]).not.toMatch(/latitud|longitud|conductor|lavadero/);
  });

  it('cambiar solo la hora toca solo esa columna', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.actualizar({ ...base, cambios: { fechaHoraRecogida: '2026-10-09T13:00:00.000Z' } });
    expect(q.llamadasDe('update')).toEqual([[{ fecha_hora_recogida: '2026-10-09T13:00:00.000Z' }]]);
  });

  it('cambiar solo las indicaciones: vacío se guarda como nulo y no toca dirección ni coordenadas', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.actualizar({ ...base, cambios: { indicacionesAcceso: null } });
    expect(q.llamadasDe('update')).toEqual([[{ indicaciones_acceso: null }]]);
  });

  it('cambiar la dirección copia dirección y coordenadas a la entrega (entrega = recogida)', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.actualizar({
      ...base,
      cambios: { direccion: 'Cra 23 # 45-12', latitud: 5.07, longitud: -75.52 },
    });
    expect(q.llamadasDe('update')).toEqual([
      [
        {
          direccion_recogida: 'Cra 23 # 45-12',
          latitud_recogida: 5.07,
          longitud_recogida: -75.52,
          direccion_entrega: 'Cra 23 # 45-12',
          latitud_entrega: 5.07,
          longitud_entrega: -75.52,
        },
      ],
    ]);
  });

  it('nunca escribe precio, estado, created_at, updated_at, cliente, vehículo ni tipo de lavado', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.actualizar({
      ...base,
      cambios: {
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
        fechaHoraRecogida: '2026-10-09T13:00:00.000Z',
        indicacionesAcceso: 'x',
      },
    });
    const [escrito] = q.llamadasDe('update')[0] as [Record<string, unknown>];
    for (const columna of [
      'precio',
      'estado',
      'created_at',
      'updated_at',
      'cliente_id',
      'vehiculo_id',
      'tipo_lavado_id',
      'cancelado_at',
      'cancelado_por',
    ]) {
      expect(escrito).not.toHaveProperty(columna);
    }
  });

  it('cero filas (otro estado, plazo vencido o ajeno) → null', async () => {
    const { repo } = crear({ data: null });
    expect(await repo.actualizar({ ...base, cambios: { indicacionesAcceso: 'x' } })).toBeNull();
  });

  it('sin ningún cambio no consulta la base', async () => {
    const { repo, from } = crear({ data: FILA });
    await expect(repo.actualizar({ ...base, cambios: {} })).rejects.toThrow('sin cambios');
    expect(from).not.toHaveBeenCalled();
  });

  it('un error de la base se registra solo con el código, sin dirección ni coordenadas', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { repo } = crear({ error: { code: '57014', message: 'falló en cra 5 # 8 -22', details: 'cra 5' } });
    const error = await repo.actualizar({ ...base, cambios: { indicacionesAcceso: 'x' } }).catch((e: Error) => e);
    expect((error as Error).message).toBe('No se pudo actualizar el servicio (código 57014)');
    for (const [mensaje] of registro.mock.calls) expect(String(mensaje)).not.toContain('cra 5');
    registro.mockRestore();
  });
});

describe('SupabaseServiciosRepositorio · cancelar', () => {
  beforeEach(() => vi.clearAllMocks());

  const datos = { id: FILA.id, clienteId: 'cli-1', userId: 'user-9', ahora: new Date('2026-10-06T19:10:00.000Z') };

  it('pasa a «cancelado» con la hora y el actor, solo donde el servicio es del cliente y sigue en «solicitado»', async () => {
    const { repo, q } = crear({ data: { ...FILA, estado: 'cancelado' } });
    const detalle = await repo.cancelar(datos);

    expect(q.llamadasDe('update')).toEqual([
      [{ estado: 'cancelado', cancelado_at: '2026-10-06T19:10:00.000Z', cancelado_por: 'user-9' }],
    ]);
    expect(q.llamadasDe('eq')).toEqual([
      ['id', FILA.id],
      ['cliente_id', 'cli-1'],
      ['estado', 'solicitado'],
    ]);
    expect(q.llamadasDe('gte')).toEqual([]);
    expect(detalle?.estado).toBe('cancelado');
  });

  it('no escribe updated_at ni toca el precio', async () => {
    const { repo, q } = crear({ data: FILA });
    await repo.cancelar(datos);
    const [escrito] = q.llamadasDe('update')[0] as [Record<string, unknown>];
    expect(Object.keys(escrito).sort()).toEqual(['cancelado_at', 'cancelado_por', 'estado']);
  });

  it('cero filas → null', async () => {
    const { repo } = crear({ data: null });
    expect(await repo.cancelar(datos)).toBeNull();
  });

  it('un error de la base se registra solo con el código', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { repo } = crear({ error: { code: '23503', message: 'cra 5 # 8 -22' } });
    const error = await repo.cancelar(datos).catch((e: Error) => e);
    expect((error as Error).message).toBe('No se pudo cancelar el servicio (código 23503)');
    for (const [mensaje] of registro.mock.calls) expect(String(mensaje)).not.toContain('cra 5');
    registro.mockRestore();
  });
});
