import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { filaADetalle, SupabaseServiciosRepositorio } from './supabase-servicios.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// Consulta encadenable simulada: registra cada llamada; limit() y maybeSingle() cierran la consulta.
function consulta(resultado: { data?: unknown; error?: unknown }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const metodo of ['select', 'eq', 'not', 'in', 'order']) {
    cadena[metodo] = (...args: unknown[]) => {
      llamadas.push([metodo, args]);
      return cadena;
    };
  }
  for (const terminal of ['limit', 'maybeSingle']) {
    cadena[terminal] = (...args: unknown[]) => {
      llamadas.push([terminal, args]);
      return Promise.resolve({ data: null, error: null, ...resultado });
    };
  }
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

// Fila real (T24) con la relación del vehículo, como la entrega PostgREST.
const FILA = {
  id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
  estado: 'solicitado',
  cliente_id: 'cli-1',
  vehiculo_id: 'ea284f73-559e-4e84-9b32-32666d0a1d96',
  tipo_lavado_id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503',
  fecha_hora_recogida: '2026-10-08T20:30:00+00:00',
  direccion_recogida: 'cra 5 # 8 -22',
  indicaciones_acceso: 'En portería',
  precio: '60000',
  created_at: '2026-10-05T01:24:32.250579+00:00',
  tipos_lavado: { nombre: 'Lavado Premium' },
  vehiculos: { placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
};

describe('filaADetalle', () => {
  it('convierte la fila de la base: claves de la API, precio numérico y fechas ISO en UTC', () => {
    expect(filaADetalle(FILA)).toEqual({
      id: FILA.id,
      estado: 'solicitado',
      estadoPago: 'pendiente',
      clienteId: 'cli-1',
      tipoLavado: { id: FILA.tipo_lavado_id, nombre: 'Lavado Premium' },
      precio: 60000,
      vehiculo: { id: FILA.vehiculo_id, placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
      direccion: 'cra 5 # 8 -22',
      fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
      indicacionesAcceso: 'En portería',
      notas: null,
      creadoAt: '2026-10-05T01:24:32.250Z',
    });
  });

  it('acepta las relaciones como lista de uno y tolera relaciones ausentes', () => {
    const d = filaADetalle({
      ...FILA,
      indicaciones_acceso: null,
      tipos_lavado: [{ nombre: 'Estándar' }],
      vehiculos: null,
    });
    expect(d.tipoLavado.nombre).toBe('Estándar');
    expect(d.vehiculo).toEqual({ id: FILA.vehiculo_id, placa: '', marca: '', linea: '' });
    expect(d.indicacionesAcceso).toBeNull();
  });

  it('nunca devuelve coordenadas, conductor ni lavadero', () => {
    const texto = JSON.stringify(filaADetalle(FILA));
    for (const clave of ['latitud', 'longitud', 'conductor', 'lavadero']) expect(texto).not.toContain(clave);
  });
});

describe('SupabaseServiciosRepositorio · lectura', () => {
  beforeEach(() => vi.clearAllMocks());

  it('activos: del cliente, sin finalizados ni cancelados, por hora de recogida ascendente y con tope', async () => {
    const { repo, q, from } = crear({ data: [FILA] });
    const lista = await repo.listarDelCliente('cli-1', 'activos');

    expect(from).toHaveBeenCalledWith('servicios');
    expect(q.llamadasDe('select')[0][0]).toContain('vehiculos(placa, marca, linea)');
    expect(q.llamadasDe('select')[0][0]).not.toMatch(/latitud|longitud|conductor|lavadero/);
    expect(q.llamadasDe('eq')).toEqual([['cliente_id', 'cli-1']]);
    expect(q.llamadasDe('not')).toEqual([['estado', 'in', '(servicio_finalizado,cancelado)']]);
    expect(q.llamadasDe('order')).toEqual([['fecha_hora_recogida', { ascending: true }]]);
    expect(q.llamadasDe('limit')).toEqual([[50]]);
    expect(lista).toHaveLength(1);
    expect(lista[0].precio).toBe(60000);
  });

  it('historial: solo finalizados y cancelados, del más reciente al más antiguo y con tope de 50', async () => {
    const { repo, q } = crear({ data: [] });
    expect(await repo.listarDelCliente('cli-1', 'historial')).toEqual([]);

    expect(q.llamadasDe('eq')).toEqual([['cliente_id', 'cli-1']]);
    expect(q.llamadasDe('in')).toEqual([['estado', ['servicio_finalizado', 'cancelado']]]);
    expect(q.llamadasDe('order')).toEqual([
      ['fecha_hora_recogida', { ascending: false }],
      ['created_at', { ascending: false }],
    ]);
    expect(q.llamadasDe('limit')).toEqual([[50]]);
  });

  it('sin datos devuelve una lista vacía', async () => {
    const { repo } = crear({ data: null });
    expect(await repo.listarDelCliente('cli-1', 'activos')).toEqual([]);
  });

  it('buscarDetalle filtra por id Y por cliente: el ajeno y el inexistente son iguales (null)', async () => {
    const propio = crear({ data: FILA });
    expect((await propio.repo.buscarDetalle(FILA.id, 'cli-1'))?.id).toBe(FILA.id);
    expect(propio.q.llamadasDe('eq')).toEqual([
      ['id', FILA.id],
      ['cliente_id', 'cli-1'],
    ]);

    const ajeno = crear({ data: null });
    expect(await ajeno.repo.buscarDetalle(FILA.id, 'otro-cliente')).toBeNull();
  });

  it('un error de la base se registra solo con el código y no lleva la fila ni la dirección', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { repo } = crear({
      error: { code: '57014', message: 'falló con cra 5 # 8 -22', details: 'cra 5 # 8 -22' },
    });
    const error = await repo.listarDelCliente('cli-1', 'activos').catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('No se pudo listar los servicios (código 57014)');
    for (const [mensaje] of registro.mock.calls) expect(String(mensaje)).not.toContain('cra 5');
    registro.mockRestore();
  });
});
