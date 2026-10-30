import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { PagoYaCerradoError } from '../domain/pago.js';
import { SupabasePagosRepositorio } from './supabase-pagos.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// Consulta encadenable simulada: registra cada llamada; los terminales devuelven `resultado`.
function consulta(resultado: { data?: unknown; error?: unknown }) {
  const llamadas: Array<[string, unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const metodo of ['select', 'eq']) {
    cadena[metodo] = (...args: unknown[]) => {
      llamadas.push([metodo, args]);
      return cadena;
    };
  }
  for (const terminal of ['maybeSingle', 'limit']) {
    cadena[terminal] = (...args: unknown[]) => {
      llamadas.push([terminal, args]);
      return Promise.resolve({ data: null, error: null, ...resultado });
    };
  }
  // listarIntentosPendientes termina en order() y listarIntentosPendientesGlobal sigue con limit(): order devuelve una
  // promesa que además conserva los métodos de la cadena.
  cadena.order = (...args: unknown[]) => {
    llamadas.push(['order', args]);
    return Object.assign(Promise.resolve({ data: null, error: null, ...resultado }), cadena);
  };
  return { cadena, llamadasDe: (m: string) => llamadas.filter(([x]) => x === m).map(([, a]) => a) };
}

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'service-role-de-prueba'),
} as unknown as ConfigService;

function crear(resultado: { data?: unknown; error?: unknown }, rpcResultado: { data?: unknown; error?: unknown } = {}) {
  const q = consulta(resultado);
  const from = vi.fn(() => q.cadena);
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null, ...rpcResultado });
  const getUserById = vi.fn().mockResolvedValue({ data: { user: { email: 'ana@correo.test' } } });
  vi.mocked(createClient).mockReturnValue({ from, rpc, auth: { admin: { getUserById } } } as never);
  return { repo: new SupabasePagosRepositorio(config), q, from, rpc };
}

const FILA_INTENTO = {
  id: 'i1',
  pago_id: 'p1',
  metodo_pago: 'pse',
  id_request: 'ABC',
  transaccion_id: '17288',
  estado: 'pendiente',
  created_at: '2026-10-29T11:00:00+00:00',
  pagos: { servicio_id: 'svc-1' },
};

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});

describe('SupabasePagosRepositorio', () => {
  it('buscarServicio mapea relaciones de objeto o de arreglo', async () => {
    const { repo, q } = crear({
      data: {
        id: 'svc-1',
        precio: '45000.00',
        estado: 'solicitado',
        estado_pago: 'pendiente',
        direccion_recogida: 'Calle 1',
        tipos_lavado: [{ nombre: 'General' }],
        clientes: { user_id: 'user-1' },
      },
    });
    expect(await repo.buscarServicio('svc-1')).toEqual({
      id: 'svc-1',
      clienteUserId: 'user-1',
      precio: 45000,
      estado: 'solicitado',
      estadoPago: 'pendiente',
      direccion: 'Calle 1',
      tipoLavadoNombre: 'General',
    });
    expect(q.llamadasDe('eq')).toEqual([['id', 'svc-1']]);
  });

  it('buscarDatosPagador junta el perfil del cliente con el correo de auth', async () => {
    const { repo } = crear({ data: { nombre: 'Ana', apellido: null, cedula: '1000000000', telefono: null } });
    expect(await repo.buscarDatosPagador('user-1')).toEqual({
      nombre: 'Ana',
      apellido: null,
      cedula: '1000000000',
      telefono: null,
      email: 'ana@correo.test',
    });
  });

  it('buscarPagoDeServicio filtra por concepto «servicio» (no toca la tarifa de desplazamiento)', async () => {
    const { repo, q, from } = crear({
      data: { id: 'p1', servicio_id: 'svc-1', monto: '45000', estado: 'pagado', metodo_pago: 'breb', transaccion_id: '1' },
    });
    expect(await repo.buscarPagoDeServicio('svc-1')).toEqual({
      id: 'p1',
      servicioId: 'svc-1',
      monto: 45000,
      estado: 'pagado',
      metodoPago: 'breb',
      transaccionId: '1',
    });
    expect(from).toHaveBeenCalledWith('pagos');
    expect(q.llamadasDe('eq')).toEqual([
      ['servicio_id', 'svc-1'],
      ['concepto', 'servicio'],
    ]);
  });

  it('los intentos traen el servicio por la relación con pagos', async () => {
    const { repo, q } = crear({ data: [FILA_INTENTO] });
    const [intento] = await repo.listarIntentosPendientesGlobal(50);
    expect(intento).toEqual({
      id: 'i1',
      pagoId: 'p1',
      servicioId: 'svc-1',
      metodoPago: 'pse',
      idRequest: 'ABC',
      transaccionId: '17288',
      estado: 'pendiente',
      creadoAt: '2026-10-29T11:00:00.000Z',
      payloadRespuesta: null,
      expiraEn: null,
    });
    expect(q.llamadasDe('order')).toEqual([['created_at', { ascending: true }]]);
    expect(q.llamadasDe('limit')).toEqual([[50]]);

    const otro = crear({ data: [FILA_INTENTO] });
    expect(await otro.repo.listarIntentosPendientes('p1')).toHaveLength(1);
    expect(otro.q.llamadasDe('eq')).toEqual([
      ['pago_id', 'p1'],
      ['estado', 'pendiente'],
    ]);
  });

  it('registrarIntento llama a la función SQL con todos los parámetros', async () => {
    const { repo, rpc } = crear({}, { data: 'intento-1' });
    const id = await repo.registrarIntento({
      servicioId: 'svc-1',
      monto: 45000,
      metodoPago: 'breb',
      referencia: 'LAVA-1',
      idRequest: null,
      idempotencyKey: 'uuid',
      transaccionId: '17289',
      payload: { key: '@LLAVE' },
      expiraEn: '2026-10-29T10:15:00Z',
    });
    expect(id).toBe('intento-1');
    expect(rpc).toHaveBeenCalledWith('registrar_intento_pago_hu21', {
      p_servicio_id: 'svc-1',
      p_monto: 45000,
      p_metodo: 'breb',
      p_referencia: 'LAVA-1',
      p_id_request: null,
      p_idempotency_key: 'uuid',
      p_transaccion_id: '17289',
      p_payload: { key: '@LLAVE' },
      p_expira_en: '2026-10-29T10:15:00Z',
    });
  });

  it('ES409 de la base → PagoYaCerradoError; otro error → mensaje sin el detalle de la base', async () => {
    const datos = {
      servicioId: 's',
      monto: 1,
      metodoPago: 'pse' as const,
      referencia: 'r',
      idRequest: 'x',
      idempotencyKey: 'k',
      transaccionId: 't',
      payload: {},
      expiraEn: null,
    };
    await expect(crear({}, { error: { code: 'ES409', message: 'El pago ya está pagado' } }).repo.registrarIntento(datos))
      .rejects.toBeInstanceOf(PagoYaCerradoError);
    await expect(crear({}, { error: { code: '57014', message: 'canceling statement' } }).repo.registrarIntento(datos))
      .rejects.toThrow(/^No se pudo registrar el intento de pago$/);
  });

  it('sincronizarIntento delega en la función atómica y devuelve el estado del pago', async () => {
    const { repo, rpc } = crear({}, { data: 'pagado' });
    expect(await repo.sincronizarIntento('i1', 'pagado', { codigo: 1 })).toBe('pagado');
    expect(rpc).toHaveBeenCalledWith('sincronizar_intento_pago_hu21', {
      p_intento_id: 'i1',
      p_estado: 'pagado',
      p_payload: { codigo: 1 },
    });
  });
});
