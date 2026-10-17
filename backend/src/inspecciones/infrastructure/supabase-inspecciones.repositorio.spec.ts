import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import { SupabaseInspeccionesRepositorio } from './supabase-inspecciones.repositorio.js';

// HU13 · T27. Repositorio con Supabase y la LLAVE DE SERVICIO: las tablas no se tocan desde la app. Se prueba contra un cliente
// simulado que registra cada consulta (tabla, filtros, orden) y cada RPC con sus parámetros EXACTOS, y que devuelve lo que la base
// real devuelve (to_jsonb de la fila, SQLSTATE H13xx…).
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

type Respuesta = { data?: unknown; error?: unknown };
interface Consulta {
  tabla: string;
  pasos: unknown[][];
}

// Cliente simulado: `.from(t)` devuelve un constructor encadenable (y esperable) que anota cada paso; `resolver` decide qué responde.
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
const paso = (c: Consulta, nombre: string) => c.pasos.filter((p) => p[0] === nombre);
const tiene = (c: Consulta, nombre: string, ...args: unknown[]) => paso(c, nombre).some((p) => JSON.stringify(p.slice(1)) === JSON.stringify(args));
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
const TOMA = '33333333-3333-4333-8333-333333333333';
const CLAVE = '44444444-4444-4444-8444-444444444444';
const USUARIO = '55555555-5555-4555-8555-555555555555';

const filaToma = (extra: Record<string, unknown> = {}) => ({
  id: TOMA,
  inspeccion_id: INSPECCION,
  angulo: 'frontal',
  intento: 1,
  estado: 'subida',
  foto_url: `${INSPECCION}/objeto-1.jpg`,
  aceptable: true,
  problemas: [],
  con_advertencias: false,
  clave_toma: CLAVE,
  created_at: '2026-10-14T12:00:00+00:00',
  ...extra,
});
const tomaEsperada = (extra: Record<string, unknown> = {}) => ({
  id: TOMA,
  inspeccionId: INSPECCION,
  angulo: 'frontal',
  intento: 1,
  estado: 'subida',
  ruta: `${INSPECCION}/objeto-1.jpg`,
  aceptable: true,
  problemas: [],
  conAdvertencias: false,
  claveToma: CLAVE,
  ...extra,
});

describe('SupabaseInspeccionesRepositorio', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  it('se conecta con la URL y la LLAVE DE SERVICIO, sin guardar sesión', () => {
    crear();
    expect(createClient).toHaveBeenCalledWith('https://x.supabase.test', 'llave-de-servicio-de-prueba', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  describe('obtenerServicio', () => {
    it('lee el servicio y el user id de su conductor (dos consultas)', async () => {
      const { repo, consultas } = crear((c) =>
        c.tabla === 'servicios' ? { data: { id: SERVICIO, estado: 'inspeccion_inicial', conductor_id: 'c-1' } } : { data: { user_id: USUARIO } },
      );
      expect(await repo.obtenerServicio(SERVICIO)).toEqual({ id: SERVICIO, estado: 'inspeccion_inicial', conductorUserId: USUARIO });
      expect(consultas.map((c) => c.tabla)).toEqual(['servicios', 'conductores']);
      expect(tiene(consultas[0], 'eq', 'id', SERVICIO)).toBe(true);
      expect(tiene(consultas[1], 'eq', 'id', 'c-1')).toBe(true);
    });

    it('un servicio sin conductor asignado → conductorUserId null, sin consultar conductores', async () => {
      const { repo, consultas } = crear(() => ({ data: { id: SERVICIO, estado: 'solicitado', conductor_id: null } }));
      expect(await repo.obtenerServicio(SERVICIO)).toEqual({ id: SERVICIO, estado: 'solicitado', conductorUserId: null });
      expect(consultas).toHaveLength(1);
    });

    it('un servicio que no existe → null', async () => {
      const { repo } = crear(() => ({ data: null }));
      expect(await repo.obtenerServicio(SERVICIO)).toBeNull();
    });

    it('un conductor sin fila (dato roto) → conductorUserId null, nunca un error 500', async () => {
      const { repo } = crear((c) => (c.tabla === 'servicios' ? { data: { id: SERVICIO, estado: 'x', conductor_id: 'c-1' } } : { data: null }));
      expect((await repo.obtenerServicio(SERVICIO))?.conductorUserId).toBeNull();
    });

    it('un error de la base → 503, y un UUID mal formado (22P02) → 404', async () => {
      expect((await fallo(crear(() => ({ error: { code: '57014', message: 'timeout con detalles' } })).repo.obtenerServicio(SERVICIO))).getStatus()).toBe(503);
      expect((await fallo(crear(() => ({ error: { code: '22P02', message: 'invalid uuid' } })).repo.obtenerServicio('x'))).getStatus()).toBe(404);
    });
  });

  describe('inspecciones', () => {
    it('obtenerInspeccion filtra por servicio y tipo «inicial» y mapea la fila', async () => {
      const { repo, consultas } = crear(() => ({ data: { id: INSPECCION, servicio_id: SERVICIO, estado: 'cerrada', version_plantilla: 1 } }));
      expect(await repo.obtenerInspeccion(SERVICIO)).toEqual({ id: INSPECCION, servicioId: SERVICIO, estado: 'cerrada', versionPlantilla: 1 });
      expect(consultas[0].tabla).toBe('inspecciones');
      expect(tiene(consultas[0], 'eq', 'servicio_id', SERVICIO)).toBe(true);
      expect(tiene(consultas[0], 'eq', 'tipo', 'inicial')).toBe(true);
    });

    it('obtenerInspeccion sin fila → null; una versión nula se conserva como null', async () => {
      expect(await crear(() => ({ data: null })).repo.obtenerInspeccion(SERVICIO)).toBeNull();
      const { repo } = crear(() => ({ data: { id: INSPECCION, servicio_id: SERVICIO, estado: 'en_curso', version_plantilla: null } }));
      expect((await repo.obtenerInspeccion(SERVICIO))?.versionPlantilla).toBeNull();
    });

    it('una fila con un estado desconocido (dato roto) no se interpreta como «cerrada» ni «en curso»: 503', async () => {
      const { repo } = crear(() => ({ data: { id: INSPECCION, servicio_id: SERVICIO, estado: 'rara', version_plantilla: null } }));
      expect((await fallo(repo.obtenerInspeccion(SERVICIO))).getStatus()).toBe(503);
    });

    it('abrirInspeccion hace un upsert idempotente por (servicio_id, tipo) y devuelve la fila', async () => {
      const { repo, consultas } = crear((c) =>
        paso(c, 'upsert').length > 0 ? {} : { data: { id: INSPECCION, servicio_id: SERVICIO, estado: 'en_curso', version_plantilla: null } },
      );
      const r = await repo.abrirInspeccion(SERVICIO);
      expect(r).toEqual({ id: INSPECCION, servicioId: SERVICIO, estado: 'en_curso', versionPlantilla: null });
      const upsert = paso(consultas[0], 'upsert')[0];
      expect(upsert[1]).toEqual({ servicio_id: SERVICIO, tipo: 'inicial' });
      expect(upsert[2]).toEqual({ onConflict: 'servicio_id,tipo', ignoreDuplicates: true });
    });

    it('abrirInspeccion no manda estado ni datos de cierre (los pone la base)', async () => {
      const { repo, consultas } = crear((c) => (paso(c, 'upsert').length > 0 ? {} : { data: { id: INSPECCION, servicio_id: SERVICIO, estado: 'en_curso', version_plantilla: null } }));
      await repo.abrirInspeccion(SERVICIO);
      expect(JSON.stringify(paso(consultas[0], 'upsert'))).not.toMatch(/estado|cerrada/);
    });

    it('si tras el upsert la fila no aparece → 503 (no se inventa una inspección)', async () => {
      const { repo } = crear(() => ({ data: null }));
      expect((await fallo(repo.abrirInspeccion(SERVICIO))).getStatus()).toBe(503);
    });
  });

  describe('tomas', () => {
    it('listarTomas pide las de la inspección, de la más antigua a la más nueva, y mapea foto_url a ruta', async () => {
      const { repo, consultas } = crear(() => ({
        data: [filaToma(), filaToma({ id: 'toma-2', intento: 2, estado: 'confirmada', con_advertencias: true, aceptable: false, problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }] })],
      }));
      const tomas = await repo.listarTomas(INSPECCION);
      expect(tomas).toEqual([
        tomaEsperada(),
        tomaEsperada({ id: 'toma-2', intento: 2, estado: 'confirmada', conAdvertencias: true, aceptable: false, problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }] }),
      ]);
      expect(tiene(consultas[0], 'eq', 'inspeccion_id', INSPECCION)).toBe(true);
      expect(tiene(consultas[0], 'order', 'created_at', { ascending: true })).toBe(true);
    });

    it('sin tomas → lista vacía; los problemas mal formados se descartan; un aceptable nulo se conserva', async () => {
      expect(await crear(() => ({ data: [] })).repo.listarTomas(INSPECCION)).toEqual([]);
      expect(await crear(() => ({ data: null })).repo.listarTomas(INSPECCION)).toEqual([]);
      const { repo } = crear(() => ({ data: [filaToma({ aceptable: null, problemas: [{ codigo: 'OSCURA', texto: 'x' }, { raro: 1 }, 'texto', null] })] }));
      const [t] = await repo.listarTomas(INSPECCION);
      expect(t.aceptable).toBeNull();
      expect(t.problemas).toEqual([{ codigo: 'OSCURA', texto: 'x' }]);
    });

    it('obtenerToma y buscarTomaPorClave filtran por id y por clave_toma; sin fila → null', async () => {
      const a = crear(() => ({ data: filaToma() }));
      expect(await a.repo.obtenerToma(TOMA)).toEqual(tomaEsperada());
      expect(tiene(a.consultas[0], 'eq', 'id', TOMA)).toBe(true);
      const b = crear(() => ({ data: filaToma() }));
      expect(await b.repo.buscarTomaPorClave(CLAVE)).toEqual(tomaEsperada());
      expect(tiene(b.consultas[0], 'eq', 'clave_toma', CLAVE)).toBe(true);
      expect(await crear(() => ({ data: null })).repo.obtenerToma(TOMA)).toBeNull();
      expect(await crear(() => ({ data: null })).repo.buscarTomaPorClave(CLAVE)).toBeNull();
    });

    it('un estado de toma desconocido (dato roto) → 503', async () => {
      const { repo } = crear(() => ({ data: filaToma({ estado: 'rara' }) }));
      expect((await fallo(repo.obtenerToma(TOMA))).getStatus()).toBe(503);
    });
  });

  describe('registrarToma (hu13_registrar_toma)', () => {
    const entrada = {
      inspeccionId: INSPECCION,
      angulo: 'frontal',
      claveToma: CLAVE,
      ruta: `${INSPECCION}/objeto-1.jpg`,
      metricas: { ladoLargo: 1600 },
      aceptable: false,
      problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }],
      maxIntentos: 8,
    };

    it('llama a la función con los parámetros EXACTOS, incluido p_max_intentos = 8', async () => {
      const { repo, rpc } = crear(undefined, { hu13_registrar_toma: { data: { repetida: false, foto: filaToma() } } });
      await repo.registrarToma(entrada);
      expect(rpc).toHaveBeenCalledWith('hu13_registrar_toma', {
        p_inspeccion_id: INSPECCION,
        p_angulo: 'frontal',
        p_clave_toma: CLAVE,
        p_ruta: `${INSPECCION}/objeto-1.jpg`,
        p_metricas: { ladoLargo: 1600 },
        p_aceptable: false,
        p_problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }],
        p_max_intentos: 8,
      });
    });

    it('mapea la respuesta {repetida, foto} (to_jsonb de la fila)', async () => {
      const nueva = await crear(undefined, { hu13_registrar_toma: { data: { repetida: false, foto: filaToma() } } }).repo.registrarToma(entrada);
      expect(nueva).toEqual({ repetida: false, toma: tomaEsperada() });
      const repetida = await crear(undefined, { hu13_registrar_toma: { data: { repetida: true, foto: filaToma({ intento: 3 }) } } }).repo.registrarToma(entrada);
      expect(repetida.repetida).toBe(true);
      expect(repetida.toma.intento).toBe(3);
    });

    it.each([
      ['H1301', 409, 'INSPECCION_CERRADA'],
      ['H1302', 409, 'DEMASIADOS_INTENTOS'],
      ['H1303', 409, 'CLAVE_TOMA_NO_VALIDA'],
      ['P0002', 404, 'NO_ENCONTRADO'],
    ])('el SQLSTATE %s de la función → %i %s', async (sqlstate, estado, esperado) => {
      const { repo } = crear(undefined, { hu13_registrar_toma: { error: { code: sqlstate, message: 'texto crudo' } } });
      const e = await fallo(repo.registrarToma(entrada));
      expect([e.getStatus(), code(e)]).toEqual([estado, esperado]);
    });

    it('una respuesta sin forma (null, sin foto) → 503, nunca un 500 ni un TypeError', async () => {
      for (const data of [null, {}, { repetida: false }, 'texto', { repetida: false, foto: 'x' }]) {
        const { repo } = crear(undefined, { hu13_registrar_toma: { data } });
        expect((await fallo(repo.registrarToma(entrada))).getStatus()).toBe(503);
      }
    });
  });

  describe('confirmarToma y descartarToma', () => {
    it('confirmarToma actualiza SOLO una toma «subida» con quién confirma y la bandera; la hora la pone la base', async () => {
      const { repo, consultas } = crear(() => ({ data: filaToma({ estado: 'confirmada', con_advertencias: true }) }));
      const r = await repo.confirmarToma(TOMA, USUARIO, true);
      expect(r).toEqual(tomaEsperada({ estado: 'confirmada', conAdvertencias: true }));
      const [, cambios] = paso(consultas[0], 'update')[0];
      expect(cambios).toEqual({ estado: 'confirmada', confirmada_por: USUARIO, con_advertencias: true });
      expect(JSON.stringify(cambios)).not.toMatch(/confirmada_at/);
      expect(tiene(consultas[0], 'eq', 'id', TOMA)).toBe(true);
      expect(tiene(consultas[0], 'eq', 'estado', 'subida')).toBe(true);
    });

    it('si no había una toma «subida» (otra petición se adelantó) → 409 FOTO_NO_VIGENTE', async () => {
      const { repo } = crear(() => ({ data: null }));
      const e = await fallo(repo.confirmarToma(TOMA, USUARIO, false));
      expect([e.getStatus(), code(e)]).toEqual([409, 'FOTO_NO_VIGENTE']);
    });

    it('un trigger que rechaza por inspección cerrada (P0001) → 409 INSPECCION_CERRADA', async () => {
      const { repo } = crear(() => ({ error: { code: 'P0001', message: 'La inspección está cerrada: sus fotos no cambian' } }));
      expect(code(await fallo(repo.confirmarToma(TOMA, USUARIO, false)))).toBe('INSPECCION_CERRADA');
    });

    it('descartarToma pasa la toma «subida» a «descartada»; sin toma «subida» → 409 FOTO_NO_VIGENTE', async () => {
      const { repo, consultas } = crear(() => ({ data: filaToma({ estado: 'descartada' }) }));
      expect((await repo.descartarToma(TOMA)).estado).toBe('descartada');
      expect(paso(consultas[0], 'update')[0][1]).toEqual({ estado: 'descartada' });
      expect(tiene(consultas[0], 'eq', 'estado', 'subida')).toBe(true);
      expect(code(await fallo(crear(() => ({ data: null })).repo.descartarToma(TOMA)))).toBe('FOTO_NO_VIGENTE');
    });
  });

  describe('cerrarInspeccion (hu13_cerrar_inspeccion)', () => {
    it('llama a la función con la inspección, el actor, los obligatorios y la versión', async () => {
      const { repo, rpc } = crear(undefined, { hu13_cerrar_inspeccion: { data: { cerrada: true, repetida: false } } });
      await repo.cerrarInspeccion(INSPECCION, USUARIO, ['frontal', 'trasera'], 1);
      expect(rpc).toHaveBeenCalledWith('hu13_cerrar_inspeccion', {
        p_inspeccion_id: INSPECCION,
        p_actor: USUARIO,
        p_obligatorios: ['frontal', 'trasera'],
        p_version: 1,
      });
    });

    it('mapea cerrada, repetida y los obligatorios que faltan', async () => {
      const ok = await crear(undefined, { hu13_cerrar_inspeccion: { data: { cerrada: true, repetida: true } } }).repo.cerrarInspeccion(INSPECCION, USUARIO, ['x'], 1);
      expect(ok).toEqual({ cerrada: true, faltan: [], repetida: true });
      const faltan = await crear(undefined, { hu13_cerrar_inspeccion: { data: { cerrada: false, faltan: ['trasera', 'tablero'] } } }).repo.cerrarInspeccion(INSPECCION, USUARIO, ['x'], 1);
      expect(faltan).toEqual({ cerrada: false, faltan: ['trasera', 'tablero'], repetida: false });
    });

    it('errores de la base y respuestas sin forma → ErrorInspeccion (404 o 503), nunca crudo', async () => {
      const a = crear(undefined, { hu13_cerrar_inspeccion: { error: { code: 'P0002', message: 'inspeccion_no_existe' } } });
      expect((await fallo(a.repo.cerrarInspeccion(INSPECCION, USUARIO, [], 1))).getStatus()).toBe(404);
      for (const data of [null, {}, 'x', { cerrada: 'si' }]) {
        const { repo } = crear(undefined, { hu13_cerrar_inspeccion: { data } });
        expect((await fallo(repo.cerrarInspeccion(INSPECCION, USUARIO, [], 1))).getStatus()).toBe(503);
      }
    });
  });

  describe('privacidad', () => {
    it('no filtra el mensaje ni los detalles de la base en la respuesta', async () => {
      const { repo } = crear(() => ({ error: { code: '42501', message: 'permission denied for table inspeccion_fotos', details: 'ruta-secreta/objeto.jpg' } }));
      const e = await fallo(repo.listarTomas(INSPECCION));
      expect(JSON.stringify(e.getResponse())).not.toMatch(/permission|inspeccion_fotos|ruta-secreta|jpg/);
    });

    it('lo que registra en el log es solo la operación y el código de la base: nunca el mensaje, los detalles ni las rutas', async () => {
      const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { repo } = crear(() => ({ error: { code: '42501', message: 'permission denied for table inspeccion_fotos', details: 'ruta-secreta/objeto.jpg' } }));
      await fallo(repo.listarTomas(INSPECCION));
      const texto = error.mock.calls.map((c) => String(c[0])).join(' ');
      expect(texto).toContain('42501');
      expect(texto).not.toMatch(/permission|inspeccion_fotos|ruta-secreta|jpg|denied/);
    });
  });
});
