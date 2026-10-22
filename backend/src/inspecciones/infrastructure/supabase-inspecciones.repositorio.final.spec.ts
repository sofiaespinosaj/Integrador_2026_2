import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import { SupabaseInspeccionesRepositorio } from './supabase-inspecciones.repositorio.js';

// HU18 · T16 · RH18-21, RH18-22, RH18-60, RH18-61, CA-16. El repositorio con Supabase para la inspección FINAL: el tipo viaja como
// parámetro (la inicial sigue por defecto), las funciones hu18_* se llaman con sus parámetros EXACTOS y todo error sale como ErrorInspeccion.
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

type Respuesta = { data?: unknown; error?: unknown };
interface Consulta {
  tabla: string;
  pasos: unknown[][];
}

function crear(resolver: (c: Consulta) => Respuesta = () => ({}), rpcs: Record<string, Respuesta> = {}) {
  const consultas: Consulta[] = [];
  const from = (tabla: string) => {
    const consulta: Consulta = { tabla, pasos: [] };
    consultas.push(consulta);
    const constructor: unknown = new Proxy(
      {},
      {
        get: (_o, propiedad) => {
          if (propiedad === 'then') {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
              Promise.resolve({ data: null, error: null, ...resolver(consulta) }).then(ok, ko);
          }
          return (...argumentos: unknown[]) => {
            consulta.pasos.push([propiedad, ...argumentos]);
            return constructor;
          };
        },
      },
    );
    return constructor;
  };
  const rpc = vi.fn(async (nombre: string) => ({ data: null, error: null, ...rpcs[nombre] }));
  vi.mocked(createClient).mockReturnValue({ from, rpc } as never);
  return { repo: new SupabaseInspeccionesRepositorio(config), consultas, rpc };
}
const tiene = (c: Consulta, nombre: string, ...args: unknown[]) =>
  c.pasos.some((p) => p[0] === nombre && JSON.stringify(p.slice(1)) === JSON.stringify(args));
const fallo = async (p: Promise<unknown>): Promise<ErrorInspeccion> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error');
};
const code = (e: ErrorInspeccion) => (e.getResponse() as { code: string }).code;

const SERVICIO = '11111111-1111-4111-8111-111111111111';
const INSPECCION = '22222222-2222-4222-8222-222222222222';
const EXC = '66666666-6666-4666-8666-666666666666';
const USUARIO = '55555555-5555-4555-8555-555555555555';
const filaInspeccion = (extra: Record<string, unknown> = {}) => ({ id: INSPECCION, servicio_id: SERVICIO, estado: 'cerrada', version_plantilla: 1, ...extra });
const filaToma = { id: '33333333-3333-4333-8333-333333333333', inspeccion_id: INSPECCION, angulo: 'frontal', intento: 1, estado: 'confirmada', foto_url: `${INSPECCION}/a.jpg`, aceptable: true, problemas: [], con_advertencias: false, clave_toma: null };

beforeEach(() => vi.clearAllMocks());

describe('tipo de inspección', () => {
  it('por defecto consulta la INICIAL (sin cambios) y con tipo final consulta la final', async () => {
    const a = crear(() => ({ data: filaInspeccion() }));
    await a.repo.obtenerInspeccion(SERVICIO);
    expect(tiene(a.consultas[0], 'eq', 'tipo', 'inicial')).toBe(true);
    const b = crear(() => ({ data: filaInspeccion() }));
    await b.repo.obtenerInspeccion(SERVICIO, 'final');
    expect(tiene(b.consultas[0], 'eq', 'tipo', 'final')).toBe(true);
    expect(tiene(b.consultas[0], 'eq', 'tipo', 'inicial')).toBe(false);
  });

  it('abrirInspeccion hace upsert del tipo pedido (inicial por defecto) y la lee de vuelta con el mismo tipo', async () => {
    const a = crear(() => ({ data: filaInspeccion({ estado: 'en_curso' }) }));
    await a.repo.abrirInspeccion(SERVICIO);
    expect(JSON.stringify(a.consultas[0].pasos[0])).toContain('"tipo":"inicial"');
    const b = crear(() => ({ data: filaInspeccion({ estado: 'en_curso' }) }));
    const r = await b.repo.abrirInspeccion(SERVICIO, 'final');
    expect(JSON.stringify(b.consultas[0].pasos[0])).toContain('"tipo":"final"');
    expect(tiene(b.consultas[1], 'eq', 'tipo', 'final')).toBe(true);
    expect(r.estado).toBe('en_curso');
  });
});

describe('listarExcepciones', () => {
  it('lee la tabla de excepciones de la inspección, de la más antigua a la más nueva', async () => {
    const { repo, consultas } = crear(() => ({ data: [{ id: EXC, inspeccion_id: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', estado: 'activa' }] }));
    const r = await repo.listarExcepciones(INSPECCION);
    expect(r).toEqual([{ id: EXC, inspeccionId: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', estado: 'activa' }]);
    expect(consultas[0].tabla).toBe('inspeccion_excepciones');
    expect(tiene(consultas[0], 'eq', 'inspeccion_id', INSPECCION)).toBe(true);
    expect(consultas[0].pasos.some((p) => p[0] === 'order' && p[1] === 'created_at')).toBe(true);
  });

  it('una fila con forma rota es un 503 (NO_DISPONIBLE), no un TypeError', async () => {
    const { repo } = crear(() => ({ data: [{ id: EXC, estado: 'rara' }] }));
    expect(code(await fallo(repo.listarExcepciones(INSPECCION)))).toBe('NO_DISPONIBLE');
  });

  it('un error de la base sale traducido, sin su texto', async () => {
    const { repo } = crear(() => ({ error: { code: '42501', message: 'permission denied for table x' } }));
    const e = await fallo(repo.listarExcepciones(INSPECCION));
    expect(code(e)).toBe('NO_DISPONIBLE');
    expect(JSON.stringify(e.getResponse())).not.toMatch(/permission|table/);
  });
});

describe('base inicial (solo la inspección INICIAL CERRADA)', () => {
  it('listarAngulosConBaseInicial devuelve los ángulos confirmados; vacío si la inicial no existe o no está cerrada', async () => {
    const ok = crear((c) => (c.tabla === 'inspecciones' ? { data: filaInspeccion() } : { data: [{ angulo: 'frontal' }, { angulo: 'tablero' }, { angulo: 'frontal' }] }));
    expect(await ok.repo.listarAngulosConBaseInicial(SERVICIO)).toEqual(['frontal', 'tablero']);
    expect(tiene(ok.consultas[0], 'eq', 'tipo', 'inicial')).toBe(true);
    expect(tiene(ok.consultas[1], 'eq', 'estado', 'confirmada')).toBe(true);
    const abierta = crear(() => ({ data: filaInspeccion({ estado: 'en_curso' }) }));
    expect(await abierta.repo.listarAngulosConBaseInicial(SERVICIO)).toEqual([]);
    expect(abierta.consultas.length).toBe(1);
    const nada = crear(() => ({ data: null }));
    expect(await nada.repo.listarAngulosConBaseInicial(SERVICIO)).toEqual([]);
  });

  it('obtenerTomaInicialVigente devuelve la toma confirmada del ángulo o null', async () => {
    const ok = crear((c) => (c.tabla === 'inspecciones' ? { data: filaInspeccion() } : { data: filaToma }));
    const t = await ok.repo.obtenerTomaInicialVigente(SERVICIO, 'frontal');
    expect(t).toMatchObject({ id: filaToma.id, angulo: 'frontal', estado: 'confirmada' });
    expect(tiene(ok.consultas[1], 'eq', 'angulo', 'frontal')).toBe(true);
    expect(tiene(ok.consultas[1], 'eq', 'estado', 'confirmada')).toBe(true);
    const sin = crear((c) => (c.tabla === 'inspecciones' ? { data: filaInspeccion() } : { data: null }));
    expect(await sin.repo.obtenerTomaInicialVigente(SERVICIO, 'baul')).toBeNull();
    const abierta = crear(() => ({ data: filaInspeccion({ estado: 'en_curso' }) }));
    expect(await abierta.repo.obtenerTomaInicialVigente(SERVICIO, 'frontal')).toBeNull();
  });
});

describe('funciones hu18_* (parámetros exactos)', () => {
  const OBLIG = ['frontal', 'trasera'];
  const OPC = ['baul'];

  it('registrarExcepcion', async () => {
    const { repo, rpc } = crear(undefined, {
      hu18_registrar_excepcion: { data: { repetida: false, excepcion: { id: EXC, inspeccion_id: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', estado: 'activa' } } },
    });
    const r = await repo.registrarExcepcion({ inspeccionId: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', actorUserId: USUARIO, obligatorios: OBLIG, opcionales: OPC, maxActivas: 3 });
    expect(r).toEqual({ repetida: false, excepcion: { id: EXC, inspeccionId: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', estado: 'activa' } });
    expect(rpc).toHaveBeenCalledWith('hu18_registrar_excepcion', {
      p_inspeccion_id: INSPECCION, p_angulo: 'tablero', p_motivo: 'acceso_bloqueado', p_actor: USUARIO, p_obligatorios: OBLIG, p_opcionales: OPC, p_max_activas: 3,
    });
  });

  it('retirarExcepcion', async () => {
    const { repo, rpc } = crear(undefined, { hu18_retirar_excepcion: { data: { repetida: true } } });
    expect(await repo.retirarExcepcion(INSPECCION, EXC, USUARIO)).toEqual({ repetida: true });
    expect(rpc).toHaveBeenCalledWith('hu18_retirar_excepcion', { p_inspeccion_id: INSPECCION, p_excepcion_id: EXC, p_actor: USUARIO });
  });

  it('cerrarInspeccionFinal: cierra, o devuelve lo que falta', async () => {
    const cierra = crear(undefined, { hu18_cerrar_inspeccion_final: { data: { cerrada: true, repetida: false, excepciones: 2 } } });
    const entrada = { inspeccionId: INSPECCION, actorUserId: USUARIO, obligatorios: OBLIG, opcionales: OPC, version: 1, maxActivas: 3 };
    expect(await cierra.repo.cerrarInspeccionFinal(entrada)).toEqual({ cerrada: true, faltan: [], repetida: false, excepciones: 2 });
    expect(cierra.rpc).toHaveBeenCalledWith('hu18_cerrar_inspeccion_final', {
      p_inspeccion_id: INSPECCION, p_actor: USUARIO, p_obligatorios: OBLIG, p_opcionales: OPC, p_version: 1, p_max_activas: 3,
    });
    const falta = crear(undefined, { hu18_cerrar_inspeccion_final: { data: { cerrada: false, faltan: ['frontal', 7] } } });
    expect(await falta.repo.cerrarInspeccionFinal(entrada)).toEqual({ cerrada: false, faltan: ['frontal'], repetida: false, excepciones: 0 });
  });

  it('una respuesta con otra forma es NO_DISPONIBLE', async () => {
    const { repo } = crear(undefined, { hu18_cerrar_inspeccion_final: { data: 'raro' }, hu18_registrar_excepcion: { data: { repetida: 'sí' } }, hu18_retirar_excepcion: { data: null } });
    const e = { inspeccionId: INSPECCION, actorUserId: USUARIO, obligatorios: OBLIG, opcionales: OPC, version: 1, maxActivas: 3 };
    expect(code(await fallo(repo.cerrarInspeccionFinal(e)))).toBe('NO_DISPONIBLE');
    expect(code(await fallo(repo.registrarExcepcion({ ...e, angulo: 'x', motivo: 'y' })))).toBe('NO_DISPONIBLE');
    expect(code(await fallo(repo.retirarExcepcion(INSPECCION, EXC, USUARIO)))).toBe('NO_DISPONIBLE');
  });

  it('los SQLSTATE de las funciones se traducen (H1805 trae el tope, H1802 cierra, H1803 no permite)', async () => {
    const entrada = { inspeccionId: INSPECCION, angulo: 'tablero', motivo: 'acceso_bloqueado', actorUserId: USUARIO, obligatorios: OBLIG, opcionales: OPC, maxActivas: 3 };
    for (const [sqlstate, esperado, hint] of [['H1805', 'TOPE_EXCEPCIONES', '3'], ['H1802', 'INSPECCION_CERRADA', undefined], ['H1803', 'EXCEPCION_NO_PERMITIDA', undefined]] as const) {
      const { repo } = crear(undefined, { hu18_registrar_excepcion: { error: { code: sqlstate, message: 'crudo', hint } } });
      const e = await fallo(repo.registrarExcepcion(entrada));
      expect(code(e)).toBe(esperado);
      expect(JSON.stringify(e.getResponse())).not.toMatch(/crudo/);
    }
  });
});

describe('obtenerHitos (D19)', () => {
  it('devuelve la última entrada a en_camino_regreso y la hora de cierre de la final', async () => {
    const { repo, consultas } = crear((c) =>
      c.tabla === 'historial_estados' ? { data: { created_at: '2026-10-21T10:00:00+00:00' } } : { data: { cerrada_at: '2026-10-21T10:30:00+00:00' } },
    );
    expect(await repo.obtenerHitos(SERVICIO)).toEqual({ enCaminoRegresoAt: '2026-10-21T10:00:00+00:00', cerradaAt: '2026-10-21T10:30:00+00:00' });
    const h = consultas.find((c) => c.tabla === 'historial_estados')!;
    expect(tiene(h, 'eq', 'estado', 'en_camino_regreso')).toBe(true);
    expect(tiene(h, 'eq', 'servicio_id', SERVICIO)).toBe(true);
    const i = consultas.find((c) => c.tabla === 'inspecciones')!;
    expect(tiene(i, 'eq', 'tipo', 'final')).toBe(true);
  });

  // La entrada que cuenta es la ÚLTIMA ANTERIOR (o igual) al cierre: igual que consultas/01-telemetria.sql. Si el administrador devuelve el servicio a
  // en_camino_regreso DESPUÉS del cierre, esa entrada tardía no puede ser el inicio del tiempo (daría una diferencia vacía).
  it('acota la entrada a en_camino_regreso a la hora de cierre de la final (lte created_at = cerrada_at)', async () => {
    const { repo, consultas } = crear((c) =>
      c.tabla === 'historial_estados' ? { data: { created_at: '2026-10-21T10:00:00+00:00' } } : { data: { cerrada_at: '2026-10-21T10:30:00+00:00' } },
    );
    await repo.obtenerHitos(SERVICIO);
    const h = consultas.find((c) => c.tabla === 'historial_estados')!;
    expect(tiene(h, 'lte', 'created_at', '2026-10-21T10:30:00+00:00')).toBe(true);
  });

  it('un servicio devuelto a en_camino_regreso DESPUÉS del cierre no desplaza el inicio del tiempo', async () => {
    const entradas = ['2026-10-21T10:00:00+00:00', '2026-10-21T11:00:00+00:00']; // la 2.ª es posterior al cierre (10:30)
    const { repo } = crear((c) => {
      if (c.tabla === 'inspecciones') return { data: { cerrada_at: '2026-10-21T10:30:00+00:00' } };
      // Simula lo que hace la base con los pasos de la consulta: filtra con lte y toma la última.
      const lte = c.pasos.find((p) => p[0] === 'lte' && p[1] === 'created_at')?.[2] as string | undefined;
      const validas = entradas.filter((e) => lte === undefined || e <= lte).sort().reverse();
      return { data: validas.length > 0 ? { created_at: validas[0] } : null };
    });
    const hitos = await repo.obtenerHitos(SERVICIO);
    expect(hitos).toEqual({ enCaminoRegresoAt: '2026-10-21T10:00:00+00:00', cerradaAt: '2026-10-21T10:30:00+00:00' });
  });

  it('con la final todavía abierta (sin cierre) no se acota: se usa la última entrada', async () => {
    const { repo, consultas } = crear((c) => (c.tabla === 'historial_estados' ? { data: { created_at: '2026-10-21T10:00:00+00:00' } } : { data: null }));
    expect(await repo.obtenerHitos(SERVICIO)).toEqual({ enCaminoRegresoAt: '2026-10-21T10:00:00+00:00', cerradaAt: null });
    const h = consultas.find((c) => c.tabla === 'historial_estados')!;
    expect(h.pasos.some((p) => p[0] === 'lte')).toBe(false);
  });

  it('sin datos devuelve nulos; los valores que no son texto se ignoran', async () => {
    const vacio = crear(() => ({ data: null }));
    expect(await vacio.repo.obtenerHitos(SERVICIO)).toEqual({ enCaminoRegresoAt: null, cerradaAt: null });
    const raro = crear(() => ({ data: { created_at: 5, cerrada_at: {} } }));
    expect(await raro.repo.obtenerHitos(SERVICIO)).toEqual({ enCaminoRegresoAt: null, cerradaAt: null });
  });
});
