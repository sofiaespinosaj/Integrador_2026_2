import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { DatosNuevoServicio } from '../domain/servicio.js';
import { IdDuplicadoError, TipoLavadoNoDisponibleError } from '../domain/servicios.repositorio.js';
import { filaAServicio, SupabaseServiciosRepositorio } from './supabase-servicios.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// Consulta encadenable simulada: registra cada llamada; maybeSingle(), single() y not() (que cierra la
// consulta de conteo) devuelven `resultado`.
function consulta(resultado: { data?: unknown; error?: unknown; count?: number | null }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const metodo of ['select', 'eq', 'insert']) {
    cadena[metodo] = (...args: unknown[]) => {
      llamadas.push([metodo, args]);
      return cadena;
    };
  }
  for (const terminal of ['maybeSingle', 'single', 'not']) {
    cadena[terminal] = (...args: unknown[]) => {
      llamadas.push([terminal, args]);
      return Promise.resolve({ data: null, error: null, count: null, ...resultado });
    };
  }
  const llamadasDe = (metodo: string) => llamadas.filter(([m]) => m === metodo).map(([, a]) => a);
  return { cadena, llamadas, llamadasDe };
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

// Fila como la entrega PostgREST tras el INSERT … RETURNING (columnas pedidas + relación).
const FILA = {
  id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
  estado: 'solicitado',
  cliente_id: 'cli-1',
  vehiculo_id: 'veh-1',
  tipo_lavado_id: 'tipo-1',
  fecha_hora_recogida: '2026-10-07T12:00:00+00:00',
  direccion_recogida: 'Cra 23 # 45-12, torre 2',
  latitud_recogida: 5.0703,
  longitud_recogida: -75.5138,
  indicaciones_acceso: 'Llaves en portería',
  precio: 45000,
  created_at: '2026-10-06T19:10:04.120+00:00',
  tipos_lavado: { nombre: 'Estándar' },
};

const DATOS: DatosNuevoServicio = {
  id: FILA.id,
  clienteId: 'cli-1',
  vehiculoId: 'veh-1',
  tipoLavadoId: 'tipo-1',
  fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
  direccion: 'Cra 23 # 45-12, torre 2',
  latitud: 5.0703,
  longitud: -75.5138,
  indicacionesAcceso: 'Llaves en portería',
  notas: null,
};

describe('SupabaseServiciosRepositorio', () => {
  beforeEach(() => vi.clearAllMocks());

  it('usa la llave de servicio', () => {
    crear({});
    expect(createClient).toHaveBeenCalledWith(
      'https://x.supabase.test',
      'service-role-de-prueba',
      expect.objectContaining({ auth: { persistSession: false, autoRefreshToken: false } }),
    );
  });

  describe('filaAServicio (forma real de la fila)', () => {
    it('pasa a camelCase, con precio número y fechas ISO en UTC', () => {
      expect(filaAServicio(FILA)).toEqual({
        id: FILA.id,
        estado: 'solicitado',
        estadoPago: 'pendiente',
        clienteId: 'cli-1',
        tipoLavado: { id: 'tipo-1', nombre: 'Estándar' },
        precio: 45000,
        vehiculoId: 'veh-1',
        direccion: 'Cra 23 # 45-12, torre 2',
        latitud: 5.0703,
        longitud: -75.5138,
        fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
        indicacionesAcceso: 'Llaves en portería',
  notas: null,
        creadoAt: '2026-10-06T19:10:04.120Z',
      });
    });

    it('un numeric que llega como texto se convierte en número', () => {
      expect(filaAServicio({ ...FILA, precio: '45000.00' }).precio).toBe(45000);
    });

    it('indicaciones ausentes → null; la relación como lista de uno también sirve', () => {
      const s = filaAServicio({ ...FILA, indicaciones_acceso: null, tipos_lavado: [{ nombre: '10/10' }] });
      expect(s.indicacionesAcceso).toBeNull();
      expect(s.tipoLavado.nombre).toBe('10/10');
    });
  });

  describe('buscarClientePorUsuario', () => {
    it('busca por user_id y devuelve el id con la identidad verificada', async () => {
      const { repo, q, from } = crear({ data: { id: 'cli-1', rostro_verificado: true } });
      expect(await repo.buscarClientePorUsuario('u-1')).toEqual({ id: 'cli-1', identidadVerificada: true });
      expect(from).toHaveBeenCalledWith('clientes');
      expect(q.llamadasDe('select')).toEqual([['id, rostro_verificado']]);
      expect(q.llamadasDe('eq')).toEqual([['user_id', 'u-1']]);
    });

    it.each([false, null])('rostro_verificado %j → no verificada', async (rostro) => {
      const { repo } = crear({ data: { id: 'cli-1', rostro_verificado: rostro } });
      expect((await repo.buscarClientePorUsuario('u-1'))?.identidadVerificada).toBe(false);
    });

    it('sin fila → null', async () => {
      const { repo } = crear({ data: null });
      expect(await repo.buscarClientePorUsuario('u-1')).toBeNull();
    });
  });

  describe('buscarPorId', () => {
    it('devuelve el servicio mapeado con su cliente', async () => {
      const { repo, from, q } = crear({ data: FILA });
      const s = await repo.buscarPorId(FILA.id);
      expect(s?.clienteId).toBe('cli-1');
      expect(s?.precio).toBe(45000);
      expect(from).toHaveBeenCalledWith('servicios');
      expect(q.llamadasDe('eq')).toEqual([['id', FILA.id]]);
    });

    it('sin fila → null', async () => {
      const { repo } = crear({ data: null });
      expect(await repo.buscarPorId('no-existe')).toBeNull();
    });
  });

  describe('vehiculoEsDelCliente', () => {
    it('filtra por id y por cliente_id', async () => {
      const { repo, q, from } = crear({ data: { id: 'veh-1' } });
      expect(await repo.vehiculoEsDelCliente('veh-1', 'cli-1')).toBe(true);
      expect(from).toHaveBeenCalledWith('vehiculos');
      expect(q.llamadasDe('eq')).toEqual([
        ['id', 'veh-1'],
        ['cliente_id', 'cli-1'],
      ]);
    });

    it('ajeno o inexistente → false (misma respuesta)', async () => {
      const { repo } = crear({ data: null });
      expect(await repo.vehiculoEsDelCliente('veh-9', 'cli-1')).toBe(false);
    });
  });

  describe('tipoLavadoActivo', () => {
    it('filtra por id y activo = true', async () => {
      const { repo, q, from } = crear({ data: { id: 'tipo-1' } });
      expect(await repo.tipoLavadoActivo('tipo-1')).toBe(true);
      expect(from).toHaveBeenCalledWith('tipos_lavado');
      expect(q.llamadasDe('eq')).toEqual([
        ['id', 'tipo-1'],
        ['activo', true],
      ]);
    });

    it('inactivo o inexistente → false', async () => {
      const { repo } = crear({ data: null });
      expect(await repo.tipoLavadoActivo('tipo-1')).toBe(false);
    });
  });

  describe('contarActivas', () => {
    it('cuenta todos los estados menos servicio_finalizado y cancelado', async () => {
      const { repo, q } = crear({ count: 2 });
      expect(await repo.contarActivas('cli-1')).toBe(2);
      expect(q.llamadasDe('select')).toEqual([['id', { count: 'exact', head: true }]]);
      expect(q.llamadasDe('eq')).toEqual([['cliente_id', 'cli-1']]);
      expect(q.llamadasDe('not')).toEqual([['estado', 'in', '(servicio_finalizado,cancelado)']]);
    });

    it('count nulo → 0', async () => {
      const { repo } = crear({ count: null });
      expect(await repo.contarActivas('cli-1')).toBe(0);
    });
  });

  describe('crear', () => {
    it('inserta SIN precio, con entrega igual a recogida y estado solicitado', async () => {
      const { repo, q, from } = crear({ data: FILA });
      await repo.crear(DATOS);
      expect(from).toHaveBeenCalledWith('servicios');
      const [fila] = q.llamadasDe('insert')[0] as [Record<string, unknown>];
      expect(fila).toEqual({
        id: DATOS.id,
        cliente_id: 'cli-1',
        vehiculo_id: 'veh-1',
        tipo_lavado_id: 'tipo-1',
        lavadero_id: null,
        fecha_hora_recogida: '2026-10-07T12:00:00.000Z',
        direccion_recogida: 'Cra 23 # 45-12, torre 2',
        latitud_recogida: 5.0703,
        longitud_recogida: -75.5138,
        indicaciones_acceso: 'Llaves en portería',
        notas: null,
        direccion_entrega: 'Cra 23 # 45-12, torre 2',
        latitud_entrega: 5.0703,
        longitud_entrega: -75.5138,
        estado: 'solicitado',
      });
      expect(fila).not.toHaveProperty('precio');
    });

    it('pide de vuelta el precio que dejó el trigger y devuelve el servicio mapeado', async () => {
      const { repo, q } = crear({ data: FILA });
      const s = await repo.crear(DATOS);
      const [columnas] = q.llamadasDe('select')[0] as [string];
      expect(columnas).toContain('precio');
      expect(columnas).toContain('tipos_lavado(nombre)');
      expect(s.precio).toBe(45000);
      expect(s.estado).toBe('solicitado');
    });

    it('sin indicaciones inserta null', async () => {
      const { repo, q } = crear({ data: { ...FILA, indicaciones_acceso: null } });
      await repo.crear({ ...DATOS, indicacionesAcceso: null });
      const [fila] = q.llamadasDe('insert')[0] as [Record<string, unknown>];
      expect(fila.indicaciones_acceso).toBeNull();
    });

    it('con notas inserta notas con el texto provisto (HUM4)', async () => {
      const NOTAS = 'Cuidado especial con el tapizado';
      const { repo, q } = crear({ data: { ...FILA, notas: NOTAS } });
      await repo.crear({ ...DATOS, notas: NOTAS });
      const [fila] = q.llamadasDe('insert')[0] as [Record<string, unknown>];
      expect(fila).toHaveProperty('notas', NOTAS);
    });

    it('con lavaderoId inserta lavadero_id con el UUID provisto', async () => {
      const LAV_ID = 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d';
      const { repo, q } = crear({ data: FILA });
      await repo.crear({ ...DATOS, lavaderoId: LAV_ID });
      const [fila] = q.llamadasDe('insert')[0] as [Record<string, unknown>];
      expect(fila).toHaveProperty('lavadero_id', LAV_ID);
    });

    it('sin lavaderoId inserta lavadero_id: null', async () => {
      const { repo, q } = crear({ data: FILA });
      // DATOS no tiene lavaderoId
      await repo.crear(DATOS);
      const [fila] = q.llamadasDe('insert')[0] as [Record<string, unknown>];
      expect(fila).toHaveProperty('lavadero_id', null);
    });

    it('23505 → IdDuplicadoError', async () => {
      const { repo } = crear({ error: { code: '23505', message: 'duplicate key value violates unique constraint "servicios_pkey"' } });
      await expect(repo.crear(DATOS)).rejects.toBeInstanceOf(IdDuplicadoError);
    });

    it('error del trigger de precio (P0001 con su mensaje) → TipoLavadoNoDisponibleError', async () => {
      const { repo } = crear({ error: { code: 'P0001', message: 'El tipo de lavado no existe o no está activo' } });
      await expect(repo.crear(DATOS)).rejects.toBeInstanceOf(TipoLavadoNoDisponibleError);
    });

    it('otro P0001 u otro código → error genérico (no se confunde con el tipo de lavado)', async () => {
      const { repo: a } = crear({ error: { code: 'P0001', message: 'Cambio no permitido' } });
      await expect(a.crear(DATOS)).rejects.not.toBeInstanceOf(TipoLavadoNoDisponibleError);
      const { repo: b } = crear({ error: { code: '23503', message: 'violates foreign key constraint' } });
      await expect(b.crear(DATOS)).rejects.toThrow('No se pudo crear el servicio (código 23503)');
    });
  });

  describe('privacidad en los errores y en los registros', () => {
    it('ni el error ni el log llevan la dirección, las coordenadas ni las indicaciones', async () => {
      const espia = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { repo } = crear({
        error: {
          code: '23502',
          message: 'null value in column "x" violates not-null constraint',
          details: 'Failing row contains (Cra 23 # 45-12, torre 2, 5.0703, -75.5138, Llaves en portería)',
        },
      });
      let mensaje = '';
      try {
        await repo.crear(DATOS);
      } catch (e) {
        mensaje = (e as Error).message;
      }
      const todo = `${mensaje} ${espia.mock.calls.flat().join(' ')}`;
      expect(mensaje).toBe('No se pudo crear el servicio (código 23502)');
      for (const dato of ['Cra 23', '5.0703', '-75.5138', 'Llaves en portería']) {
        expect(todo).not.toContain(dato);
      }
      espia.mockRestore();
    });

    it('un fallo de lectura también reporta solo el código', async () => {
      const { repo } = crear({ error: { code: '42501', message: 'permission denied' } });
      await expect(repo.buscarPorId('x')).rejects.toThrow('No se pudo buscar el servicio (código 42501)');
    });
  });

  describe('buscarTracking (HU12)', () => {
    function crearRepoTracking(
      servicioFila: Record<string, unknown> | null,
      ubicacionFila?: Record<string, unknown> | null,
    ) {
      const from = vi.fn((tabla: string) => {
        const q: Record<string, unknown> = {};
        for (const m of ['select', 'eq', 'order', 'limit']) {
          q[m] = () => q;
        }
        q.maybeSingle = vi.fn().mockImplementation(() => {
          if (tabla === 'servicios') return Promise.resolve({ data: servicioFila, error: null });
          if (tabla === 'conductores')
            return Promise.resolve({ data: { id: 'cond-1', nombre: 'Juan', apellido: 'Perez' }, error: null });
          if (tabla === 'ubicaciones_conductor')
            return Promise.resolve({ data: ubicacionFila ?? null, error: null });
          if (tabla === 'vehiculos')
            return Promise.resolve({ data: { placa: 'ABC123', marca: 'Mazda', linea: '3' }, error: null });
          if (tabla === 'lavaderos')
            return Promise.resolve({
              data: { id: 'lav-1', nombre: 'Lavadero Central', direccion: 'Cra 1 # 2', latitud: 5.06, longitud: -75.51 },
              error: null,
            });
          return Promise.resolve({ data: null, error: null });
        });
        return q;
      });
      vi.mocked(createClient).mockReturnValue({ from } as never);
      return { repo: new SupabaseServiciosRepositorio(config), from };
    }

    it.each(['vehiculo_entregado', 'servicio_finalizado', 'cancelado'])(
      'devuelve ultimaUbicacionConductor: null en estado «%s» para proteger la privacidad del conductor',
      async (estado) => {
        const { repo } = crearRepoTracking(
          {
            id: 'srv-1',
            estado,
            conductor_id: 'cond-1',
            direccion_recogida: 'Dir 1',
            latitud_recogida: 5.06,
            longitud_recogida: -75.51,
          },
          { latitud: 5.07, longitud: -75.52, created_at: new Date().toISOString() },
        );

        const tracking = await repo.buscarTracking('srv-1', 'cli-1');
        expect(tracking).not.toBeNull();
        expect(tracking!.ultimaUbicacionConductor).toBeNull();
      },
    );

    it('devuelve ultimaUbicacionConductor cuando el servicio está en curso activo', async () => {
      const { repo } = crearRepoTracking(
        {
          id: 'srv-1',
          estado: 'en_camino_recogida',
          conductor_id: 'cond-1',
          direccion_recogida: 'Dir 1',
          latitud_recogida: 5.06,
          longitud_recogida: -75.51,
        },
        { latitud: 5.07, longitud: -75.52, created_at: new Date().toISOString() },
      );

      const tracking = await repo.buscarTracking('srv-1', 'cli-1');
      expect(tracking).not.toBeNull();
      expect(tracking!.ultimaUbicacionConductor).toMatchObject({
        latitud: 5.07,
        longitud: -75.52,
      });
    });

    it('si no hay lavadero asignado, devuelve lavadero null y no consulta lavaderos activos arbitrarios', async () => {
      const { repo, from } = crearRepoTracking({
        id: 'srv-1',
        estado: 'conductor_asignado',
        conductor_id: 'cond-1',
        lavadero_id: null,
        direccion_recogida: 'Dir 1',
        latitud_recogida: 5.06,
        longitud_recogida: -75.51,
      });

      const tracking = await repo.buscarTracking('srv-1', 'cli-1');
      expect(tracking!.lavadero).toBeNull();
      expect(from).not.toHaveBeenCalledWith('lavaderos');
    });

    it('utiliza direccion_entrega, latitud_entrega y longitud_entrega reales del servicio', async () => {
      const { repo } = crearRepoTracking({
        id: 'srv-1',
        estado: 'en_camino_recogida',
        direccion_recogida: 'Recogida Cl 10',
        latitud_recogida: 5.06,
        longitud_recogida: -75.51,
        direccion_entrega: 'Entrega Cra 20',
        latitud_entrega: 5.08,
        longitud_entrega: -75.53,
      });

      const tracking = await repo.buscarTracking('srv-1', 'cli-1');
      expect(tracking!.entrega).toEqual({
        direccion: 'Entrega Cra 20',
        latitud: 5.08,
        longitud: -75.53,
      });
    });

    it('devuelve null si el servicio no existe o no pertenece al cliente', async () => {
      const { repo } = crearRepoTracking(null);
      const tracking = await repo.buscarTracking('srv-inexistente', 'cli-1');
      expect(tracking).toBeNull();
    });
  });
});
