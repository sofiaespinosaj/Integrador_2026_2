import { readFileSync } from 'node:fs';
import type { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ErrorReporte } from '../application/errores-reporte.js';
import { SupabaseReportesRepositorio, crearClienteAdmin } from './supabase-reportes.repositorio.js';

// HU15 · T15 · RH15-18, RH15-50, RH15-55, RH15-61. Repositorio con Supabase y la LLAVE DE SERVICIO: las tablas del reporte no se tocan desde la app.
// Las reglas (reclamo, topes de estado, usuario del servicio, inmutabilidad) viven en las funciones hu15_* y en los triggers de la migración B;
// aquí solo se llaman y se traduce lo que devuelven. Se prueba contra un cliente simulado que anota cada consulta y cada RPC con sus parámetros
// EXACTOS, y los nombres de los parámetros se cotejan contra el propio archivo SQL de la migración.
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const AHORA = new Date('2026-10-16T08:00:00.000Z');
const MIGRACION_B = readFileSync(new URL('../../../../supabase/migrations/20261016000100_hu15_b_candados_y_funciones.sql', import.meta.url), 'utf8').replace(/\r/g, '');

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
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...resolver(consulta) }).then(ok, ko);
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
  const llamadasRpc: Array<{ nombre: string; params: Record<string, unknown> }> = [];
  const rpc = vi.fn(async (nombre: string, params: Record<string, unknown>) => {
    llamadasRpc.push({ nombre, params });
    return { data: null, error: null, ...rpcs[nombre] };
  });
  const logs: string[] = [];
  const cliente = { from, rpc } as unknown as SupabaseClient;
  const repo = new SupabaseReportesRepositorio(cliente, () => AHORA, { error: (m: string) => void logs.push(m) });
  return { repo, consultas, llamadasRpc, rpc, logs };
}
const paso = (c: Consulta, nombre: string) => c.pasos.filter((p) => p[0] === nombre);
const tiene = (c: Consulta, nombre: string, ...args: unknown[]) => paso(c, nombre).some((p) => JSON.stringify(p.slice(1)) === JSON.stringify(args));
const fallo = async (p: Promise<unknown>): Promise<ErrorReporte> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorReporte);
    return e as ErrorReporte;
  }
  throw new Error('Se esperaba un error');
};
const code = async (p: Promise<unknown>) => (await fallo(p)).code;

const filaReporte = (extra: Record<string, unknown> = {}) => ({
  id: 'r1',
  inspeccion_id: 'i1',
  servicio_id: 's1',
  version: 1,
  estado: 'generando',
  generado_por: 'ia',
  motivo_manual: null,
  analisis_parcial: false,
  reclamado_at: null,
  intentos: 0,
  lotes_completados: 0,
  llamadas: 0,
  tokens: 0,
  proveedor: null,
  modelo: null,
  version_prompt: null,
  hash_respuesta: null,
  revisado_por: null,
  revisado_at: null,
  enviado_at: null,
  respondido_por: null,
  respondido_at: null,
  con_correcciones: null,
  comentario_cliente: null,
  ronda: 0,
  escalado_at: null,
  visto_conductor_at: null,
  created_at: '2026-10-16T07:00:00.000Z',
  ...extra,
});
const filaHallazgo = (extra: Record<string, unknown> = {}) => ({
  id: 'h1',
  reporte_id: 'r1',
  foto_id: 'f1',
  tipo: 'rayon',
  zona_x: 0.1,
  zona_y: 0.2,
  zona_ancho: 0.3,
  zona_alto: 0.4,
  confianza: 0.8,
  origen: 'ia',
  estado: 'propuesto',
  descripcion: 'rayón',
  comentario: null,
  no_coincide: false,
  comentario_cliente: null,
  autor_id: null,
  ...extra,
});

describe('crearClienteAdmin', () => {
  it('crea el cliente con la URL y la llave de servicio del entorno, sin guardar sesión', () => {
    const config = { getOrThrow: (k: string) => (k === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba') } as unknown as ConfigService;
    crearClienteAdmin(config);
    expect(createClient).toHaveBeenCalledWith('https://x.supabase.test', 'llave-de-servicio-de-prueba', { auth: { persistSession: false, autoRefreshToken: false } });
  });
});

describe('contrato con la migración B: cada RPC existe y recibe EXACTAMENTE los parámetros de la función', () => {
  const firmasSql = new Map<string, string[]>();
  for (const m of MIGRACION_B.matchAll(/create or replace function public\.(hu15_\w+)\(([^)]+)\)\s*returns jsonb/g)) {
    firmasSql.set(m[1]!, [...m[2]!.matchAll(/\b(p_\w+)\b/g)].map((x) => x[1]!).sort());
  }

  it('el archivo SQL define las 7 funciones del backend', () => {
    expect([...firmasSql.keys()].sort()).toEqual(
      ['hu15_agregar_hallazgos_ia', 'hu15_ajustar_reporte', 'hu15_crear_reporte', 'hu15_enviar_reporte', 'hu15_reclamar_reporte', 'hu15_responder_reporte', 'hu15_terminar_analisis'].sort(),
    );
  });

  it('el repositorio llama a las 7 con los mismos nombres de parámetro que declara el SQL', async () => {
    const { repo, llamadasRpc } = crear((c) => (c.tabla === 'reportes_estado_inicial' ? { data: filaReporte() } : {}), {
      hu15_crear_reporte: { data: { id: 'r1', estado: 'generando', version: 1, creado: true } },
      hu15_reclamar_reporte: { data: { reclamado: true, intentos: 1 } },
      hu15_agregar_hallazgos_ia: { data: { insertados: 0 } },
      hu15_terminar_analisis: { data: { estado: 'borrador_ia', repetida: false } },
      hu15_enviar_reporte: { data: { estado: 'enviado_cliente', repetida: false } },
      hu15_responder_reporte: { data: { resultado: 'aceptado', repetida: false, con_correcciones: false } },
      hu15_ajustar_reporte: { data: { id: 'r2', repetida: false } },
    });
    await repo.crearReporte('i1', true);
    await repo.reclamarReporte('r1', 3, 300);
    await repo.agregarHallazgosIa('r1', [], { llamadas: 1, tokens: 1, lotes: 1 });
    await repo.terminarAnalisis('r1', { proveedor: 'p', modelo: 'm', versionPrompt: 'v1', hash: null, motivoManual: null, parcial: false });
    await repo.enviarReporte('r1', 'u');
    await repo.responderReporte('r1', 'u', { aceptar: true, comentario: null, marcas: [], agregados: [], maxRondas: 3 });
    await repo.ajustarReporte('r1', 'u');
    expect(llamadasRpc.map((l) => l.nombre).sort()).toEqual([...firmasSql.keys()].sort());
    for (const { nombre, params } of llamadasRpc) expect(Object.keys(params).sort(), nombre).toEqual(firmasSql.get(nombre));
  });
});

describe('lecturas de lo que ya existe (HU13)', () => {
  it('obtenerServicio: junta el servicio con el user id de su conductor y de su cliente', async () => {
    const { repo, consultas } = crear((c) => {
      if (c.tabla === 'servicios') return { data: { id: 's1', estado: 'inspeccion_inicial', conductor_id: 'c1', cliente_id: 'cl1' } };
      if (c.tabla === 'conductores') return { data: { user_id: 'u-cond' } };
      if (c.tabla === 'clientes') return { data: { user_id: 'u-cli' } };
      return {};
    });
    expect(await repo.obtenerServicio('s1')).toEqual({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
    expect(tiene(consultas[0]!, 'eq', 'id', 's1')).toBe(true);
    expect(consultas.find((c) => c.tabla === 'conductores' && tiene(c, 'eq', 'id', 'c1'))).toBeDefined();
    expect(consultas.find((c) => c.tabla === 'clientes' && tiene(c, 'eq', 'id', 'cl1'))).toBeDefined();
  });

  it('obtenerServicio: sin conductor asignado no consulta conductores; un servicio inexistente es null', async () => {
    const sinConductor = crear((c) => (c.tabla === 'servicios' ? { data: { id: 's1', estado: 'solicitado', conductor_id: null, cliente_id: 'cl1' } } : c.tabla === 'clientes' ? { data: { user_id: 'u-cli' } } : {}));
    expect(await sinConductor.repo.obtenerServicio('s1')).toEqual({ id: 's1', estado: 'solicitado', conductorUserId: null, clienteUserId: 'u-cli' });
    expect(sinConductor.consultas.some((c) => c.tabla === 'conductores')).toBe(false);
    expect(await crear().repo.obtenerServicio('no-existe')).toBeNull();
  });

  it('obtenerInspeccionInicial: filtra por servicio y por tipo «inicial»', async () => {
    const { repo, consultas } = crear(() => ({ data: { id: 'i1', servicio_id: 's1', estado: 'cerrada' } }));
    expect(await repo.obtenerInspeccionInicial('s1')).toEqual({ id: 'i1', servicioId: 's1', estado: 'cerrada' });
    expect(consultas[0]!.tabla).toBe('inspecciones');
    expect(tiene(consultas[0]!, 'eq', 'servicio_id', 's1')).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'tipo', 'inicial')).toBe(true);
    expect(await crear().repo.obtenerInspeccionInicial('s1')).toBeNull();
    expect(await code(crear(() => ({ data: { id: 'i1', servicio_id: 's1', estado: 'rara' } })).repo.obtenerInspeccionInicial('s1'))).toBe('NO_DISPONIBLE');
  });

  it('listarFotosConfirmadas: solo las confirmadas de la inspección, y la ruta del objeto sale de foto_url', async () => {
    const { repo, consultas } = crear(() => ({ data: [{ id: 'f1', inspeccion_id: 'i1', angulo: 'frontal', foto_url: 'i1/a.jpg', estado: 'confirmada' }] }));
    expect(await repo.listarFotosConfirmadas('i1')).toEqual([{ id: 'f1', inspeccionId: 'i1', angulo: 'frontal', ruta: 'i1/a.jpg', estado: 'confirmada' }]);
    expect(consultas[0]!.tabla).toBe('inspeccion_fotos');
    expect(tiene(consultas[0]!, 'eq', 'inspeccion_id', 'i1')).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'estado', 'confirmada')).toBe(true);
  });

  it('obtenerFoto: por id; una fila con forma rara es un 503, no un TypeError', async () => {
    expect(await crear(() => ({ data: { id: 'f1', inspeccion_id: 'i1', angulo: 'frontal', foto_url: 'i1/a.jpg', estado: 'subida' } })).repo.obtenerFoto('f1')).toMatchObject({ id: 'f1', estado: 'subida' });
    expect(await crear().repo.obtenerFoto('x')).toBeNull();
    expect(await code(crear(() => ({ data: { id: 'f1' } })).repo.obtenerFoto('f1'))).toBe('NO_DISPONIBLE');
  });
});

describe('lecturas del reporte', () => {
  it('obtenerReporte: convierte la fila (fechas a Date, columnas a camelCase) y respeta los nulos', async () => {
    const { repo, consultas } = crear(() =>
      ({ data: filaReporte({ estado: 'enviado_cliente', enviado_at: '2026-10-16T08:00:00.000Z', revisado_por: 'u-cond', intentos: 2, tokens: 7000, proveedor: 'p', modelo: 'm', version_prompt: 'danos-v1', hash_respuesta: 'h' }) }),
    );
    const r = await repo.obtenerReporte('r1');
    expect(r).toMatchObject({
      id: 'r1', inspeccionId: 'i1', servicioId: 's1', version: 1, estado: 'enviado_cliente', generadoPor: 'ia', motivoManual: null, analisisParcial: false, reclamadoAt: null,
      intentos: 2, lotesCompletados: 0, llamadas: 0, tokens: 7000, proveedor: 'p', modelo: 'm', versionPrompt: 'danos-v1', hashRespuesta: 'h',
      revisadoPor: 'u-cond', respondidoAt: null, conCorrecciones: null, comentarioCliente: null, ronda: 0, escaladoAt: null, vistoConductorAt: null,
    });
    expect(r?.enviadoAt).toEqual(new Date('2026-10-16T08:00:00.000Z'));
    expect(r?.createdAt).toEqual(new Date('2026-10-16T07:00:00.000Z'));
    expect(consultas[0]!.tabla).toBe('reportes_estado_inicial');
    expect(tiene(consultas[0]!, 'eq', 'id', 'r1')).toBe(true);
    expect(await crear().repo.obtenerReporte('x')).toBeNull();
  });

  it.each([
    ['un estado que no existe', { estado: 'inventado' }],
    ['una fecha que no es una fecha', { created_at: 'ayer' }],
    ['un número que es texto', { version: '1' }],
    ['un motivo que no existe', { motivo_manual: 'porque sí' }],
    ['un «generado_por» raro', { generado_por: 'alguien' }],
  ])('%s en la fila → 503 genérico (no un error técnico)', async (_caso, extra) => {
    expect(await code(crear(() => ({ data: filaReporte(extra) })).repo.obtenerReporte('r1'))).toBe('NO_DISPONIBLE');
  });

  it('obtenerReporteVigente: el de ese servicio que no está «reemplazado» (el de mayor versión)', async () => {
    const { repo, consultas } = crear(() => ({ data: [filaReporte({ version: 2, estado: 'borrador_manual', generado_por: 'manual', motivo_manual: 'ajuste_discrepancia' })] }));
    expect((await repo.obtenerReporteVigente('s1'))?.version).toBe(2);
    expect(tiene(consultas[0]!, 'eq', 'servicio_id', 's1')).toBe(true);
    expect(tiene(consultas[0]!, 'neq', 'estado', 'reemplazado')).toBe(true);
    expect(tiene(consultas[0]!, 'order', 'version', { ascending: false })).toBe(true);
    expect(await crear(() => ({ data: [] })).repo.obtenerReporteVigente('s1')).toBeNull();
  });

  it('listarReportesDeInspeccion: todas las versiones, de la más antigua a la más nueva', async () => {
    const { repo, consultas } = crear(() => ({ data: [filaReporte({ version: 1, estado: 'reemplazado' }), filaReporte({ id: 'r2', version: 2 })] }));
    expect((await repo.listarReportesDeInspeccion('i1')).map((r) => r.version)).toEqual([1, 2]);
    expect(tiene(consultas[0]!, 'eq', 'inspeccion_id', 'i1')).toBe(true);
    expect(tiene(consultas[0]!, 'order', 'version', { ascending: true })).toBe(true);
  });

  it('listarHallazgos y obtenerHallazgo: arman la zona con sus 4 columnas (o null) y respetan los nulos', async () => {
    const { repo, consultas } = crear(() => ({ data: [filaHallazgo(), filaHallazgo({ id: 'h2', zona_x: null, zona_y: null, zona_ancho: null, zona_alto: null, confianza: null, origen: 'conductor', estado: 'agregado_a_mano', descripcion: null, comentario: 'nota', autor_id: 'u-cond' })] }));
    const hs = await repo.listarHallazgos('r1');
    expect(hs[0]).toEqual({ id: 'h1', reporteId: 'r1', fotoId: 'f1', tipo: 'rayon', zona: { x: 0.1, y: 0.2, ancho: 0.3, alto: 0.4 }, confianza: 0.8, origen: 'ia', estado: 'propuesto', descripcion: 'rayón', comentario: null, noCoincide: false, comentarioCliente: null, autorId: null });
    expect(hs[1]).toMatchObject({ zona: null, confianza: null, origen: 'conductor', comentario: 'nota', autorId: 'u-cond' });
    expect(consultas[0]!.tabla).toBe('reporte_hallazgos');
    expect(tiene(consultas[0]!, 'eq', 'reporte_id', 'r1')).toBe(true);
    expect((await crear(() => ({ data: filaHallazgo() })).repo.obtenerHallazgo('h1'))?.id).toBe('h1');
    expect(await crear().repo.obtenerHallazgo('x')).toBeNull();
  });

  it.each([
    ['un tipo fuera del catálogo', { tipo: 'incendio' }],
    ['un origen raro', { origen: 'robot' }],
    ['un estado raro', { estado: 'aprobado' }],
    ['no_coincide que no es booleano', { no_coincide: 'si' }],
    ['una confianza que es texto', { confianza: '0.8' }],
  ])('un hallazgo con %s → 503 genérico', async (_caso, extra) => {
    expect(await code(crear(() => ({ data: filaHallazgo(extra) })).repo.obtenerHallazgo('h1'))).toBe('NO_DISPONIBLE');
  });

  it('listarPendientesCliente: los reportes ENVIADOS de los servicios de ese cliente (unión con servicios, sin listas enormes de ids)', async () => {
    const { repo, consultas } = crear((c) => (c.tabla === 'clientes' ? { data: { id: 'cl1' } } : { data: [{ id: 'r1', servicio_id: 's1', version: 1, enviado_at: '2026-10-16T08:00:00.000Z' }] }));
    expect(await repo.listarPendientesCliente('u-cli')).toEqual([{ servicioId: 's1', reporteId: 'r1', version: 1, enviadoAt: new Date('2026-10-16T08:00:00.000Z') }]);
    const q = consultas.find((c) => c.tabla === 'reportes_estado_inicial')!;
    expect(tiene(q, 'eq', 'estado', 'enviado_cliente')).toBe(true);
    expect(tiene(q, 'eq', 'servicios.cliente_id', 'cl1')).toBe(true);
    expect(JSON.stringify(q.pasos)).toContain('servicios!inner');
  });

  it('listarPendientesCliente: una persona que no es cliente no tiene pendientes (y no consulta reportes)', async () => {
    const { repo, consultas } = crear();
    expect(await repo.listarPendientesCliente('u-x')).toEqual([]);
    expect(consultas.some((c) => c.tabla === 'reportes_estado_inicial')).toBe(false);
  });

  it('listarAvisosConductor: respuestas ya dadas, sin ver, de los servicios de ese conductor; el reporte reemplazado no cuenta', async () => {
    const { repo, consultas } = crear((c) =>
      c.tabla === 'conductores'
        ? { data: { id: 'c1' } }
        : { data: [{ id: 'r1', servicio_id: 's1', version: 1, estado: 'con_discrepancia', con_correcciones: true, respondido_at: '2026-10-16T09:00:00.000Z', escalado_at: null }] },
    );
    expect(await repo.listarAvisosConductor('u-cond')).toEqual([
      { servicioId: 's1', reporteId: 'r1', version: 1, estado: 'con_discrepancia', conCorrecciones: true, respondidoAt: new Date('2026-10-16T09:00:00.000Z'), escalado: false },
    ]);
    const q = consultas.find((c) => c.tabla === 'reportes_estado_inicial')!;
    expect(tiene(q, 'in', 'estado', ['aceptado', 'con_discrepancia'])).toBe(true);
    expect(tiene(q, 'is', 'visto_conductor_at', null)).toBe(true);
    expect(tiene(q, 'not', 'respondido_at', 'is', null)).toBe(true);
    expect(tiene(q, 'eq', 'servicios.conductor_id', 'c1')).toBe(true);
    expect(await crear().repo.listarAvisosConductor('u-x')).toEqual([]);
  });

  it('listarGenerandoReclamables: generando y sin reclamo, o con el reclamo caducado según la hora del servidor', async () => {
    const { repo, consultas } = crear(() => ({ data: [{ id: 'r1' }, { id: 'r2' }] }));
    expect(await repo.listarGenerandoReclamables(300)).toEqual(['r1', 'r2']);
    expect(tiene(consultas[0]!, 'eq', 'estado', 'generando')).toBe(true);
    expect(tiene(consultas[0]!, 'or', `reclamado_at.is.null,reclamado_at.lt.${new Date(AHORA.getTime() - 300_000).toISOString()}`)).toBe(true);
    expect(paso(consultas[0]!, 'limit')).toHaveLength(1);
  });

  it('sumarTokensDelMes: suma los reportes del mes de la hora del servidor, página a página (el límite de filas no recorta la suma)', async () => {
    const paginas = [Array.from({ length: 1000 }, () => ({ tokens: 10 })), Array.from({ length: 5 }, () => ({ tokens: 100 }))];
    const { repo, consultas } = crear((c) => {
      const [, desde] = paso(c, 'range')[0] as [string, number, number];
      return { data: paginas[desde / 1000] ?? [] };
    });
    expect(await repo.sumarTokensDelMes()).toBe(1000 * 10 + 5 * 100);
    expect(consultas).toHaveLength(2);
    expect(tiene(consultas[0]!, 'gte', 'created_at', '2026-10-01T00:00:00.000Z')).toBe(true);
    expect(tiene(consultas[1]!, 'range', 1000, 1999)).toBe(true);
  });

  it('sumarTokensDelMes ignora filas con tokens que no son un número válido (nunca devuelve NaN)', async () => {
    expect(await crear(() => ({ data: [{ tokens: 5 }, { tokens: null }, { tokens: 'x' }, { tokens: -3 }] })).repo.sumarTokensDelMes()).toBe(5);
  });
});

describe('escrituras por funciones de la base (RPC)', () => {
  it('crearReporte: llama a hu15_crear_reporte y devuelve la fila completa', async () => {
    const { repo, llamadasRpc } = crear(() => ({ data: filaReporte() }), { hu15_crear_reporte: { data: { id: 'r1', estado: 'generando', version: 1, creado: true } } });
    const r = await repo.crearReporte('i1', true);
    expect(llamadasRpc).toEqual([{ nombre: 'hu15_crear_reporte', params: { p_inspeccion_id: 'i1', p_ia_activa: true } }]);
    expect(r.creado).toBe(true);
    expect(r.reporte.id).toBe('r1');
  });

  it('crearReporte: respuesta con otra forma, o fila que no aparece → 503', async () => {
    expect(await code(crear(() => ({}), { hu15_crear_reporte: { data: { id: 'r1' } } }).repo.crearReporte('i1', true))).toBe('NO_DISPONIBLE');
    expect(await code(crear(() => ({}), { hu15_crear_reporte: { data: { id: 'r1', estado: 'generando', version: 1, creado: true } } }).repo.crearReporte('i1', true))).toBe('NO_DISPONIBLE');
  });

  it('reclamarReporte: reclamó (con los intentos) o no (con el estado)', async () => {
    const gana = crear(() => ({}), { hu15_reclamar_reporte: { data: { reclamado: true, intentos: 2 } } });
    expect(await gana.repo.reclamarReporte('r1', 3, 300)).toEqual({ reclamado: true, intentos: 2 });
    expect(gana.llamadasRpc[0]).toEqual({ nombre: 'hu15_reclamar_reporte', params: { p_reporte_id: 'r1', p_max_intentos: 3, p_lease_segundos: 300 } });
    const pierde = crear(() => ({}), { hu15_reclamar_reporte: { data: { reclamado: false, estado: 'borrador_manual' } } });
    expect(await pierde.repo.reclamarReporte('r1', 3, 300)).toEqual({ reclamado: false, estado: 'borrador_manual' });
    for (const data of [{ reclamado: false, estado: 'raro' }, { reclamado: 'si' }, null]) {
      expect(await code(crear(() => ({}), { hu15_reclamar_reporte: { data } }).repo.reclamarReporte('r1', 3, 300))).toBe('NO_DISPONIBLE');
    }
  });

  it('agregarHallazgosIa: manda los hallazgos con sus columnas de zona (nulas si no hay) y el consumo del lote', async () => {
    const { repo, llamadasRpc } = crear(() => ({}), { hu15_agregar_hallazgos_ia: { data: { insertados: 2 } } });
    const r = await repo.agregarHallazgosIa(
      'r1',
      [
        { fotoId: 'f1', tipo: 'rayon', zona: { x: 0.1, y: 0.2, ancho: 0.3, alto: 0.4 }, confianza: 0.8, descripcion: 'rayón' },
        { fotoId: 'f2', tipo: 'golpe', zona: null, confianza: 0.5, descripcion: null },
      ],
      { llamadas: 1, tokens: 1200, lotes: 1 },
    );
    expect(r).toEqual({ insertados: 2 });
    expect(llamadasRpc[0]).toEqual({
      nombre: 'hu15_agregar_hallazgos_ia',
      params: {
        p_reporte_id: 'r1',
        p_hallazgos: [
          { foto_id: 'f1', tipo: 'rayon', zona_x: 0.1, zona_y: 0.2, zona_ancho: 0.3, zona_alto: 0.4, confianza: 0.8, descripcion: 'rayón' },
          { foto_id: 'f2', tipo: 'golpe', zona_x: null, zona_y: null, zona_ancho: null, zona_alto: null, confianza: 0.5, descripcion: null },
        ],
        p_llamadas: 1,
        p_tokens: 1200,
        p_lotes: 1,
      },
    });
  });

  it('terminarAnalisis: manda la trazabilidad y el motivo; devuelve el estado y si era repetida', async () => {
    const { repo, llamadasRpc } = crear(() => ({}), { hu15_terminar_analisis: { data: { estado: 'borrador_manual', repetida: false } } });
    const r = await repo.terminarAnalisis('r1', { proveedor: 'p', modelo: 'm', versionPrompt: 'danos-v1', hash: 'abc', motivoManual: 'tope_excedido', parcial: true });
    expect(r).toEqual({ estado: 'borrador_manual', repetida: false });
    expect(llamadasRpc[0]!.params).toEqual({ p_reporte_id: 'r1', p_proveedor: 'p', p_modelo: 'm', p_version_prompt: 'danos-v1', p_hash: 'abc', p_motivo_manual: 'tope_excedido', p_parcial: true });
  });

  it('enviarReporte: pasa el usuario del TOKEN y devuelve el estado', async () => {
    const { repo, llamadasRpc } = crear(() => ({}), { hu15_enviar_reporte: { data: { estado: 'enviado_cliente', repetida: true } } });
    expect(await repo.enviarReporte('r1', 'u-cond')).toEqual({ estado: 'enviado_cliente', repetida: true });
    expect(llamadasRpc[0]).toEqual({ nombre: 'hu15_enviar_reporte', params: { p_reporte_id: 'r1', p_usuario: 'u-cond' } });
  });

  it('responderReporte: manda las marcas y los agregados con los nombres de columna de la base', async () => {
    const { repo, llamadasRpc } = crear(() => ({}), { hu15_responder_reporte: { data: { resultado: 'con_discrepancia', repetida: false, con_correcciones: true } } });
    const r = await repo.responderReporte('r1', 'u-cli', {
      aceptar: false,
      comentario: 'no coincide',
      marcas: [{ hallazgoId: 'h1', noCoincide: true, comentario: 'no lo veo' }],
      agregados: [{ fotoId: 'f2', tipo: 'golpe', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: null }],
      maxRondas: 3,
    });
    expect(r).toEqual({ resultado: 'con_discrepancia', repetida: false, conCorrecciones: true });
    expect(llamadasRpc[0]).toEqual({
      nombre: 'hu15_responder_reporte',
      params: {
        p_reporte_id: 'r1',
        p_usuario: 'u-cli',
        p_aceptar: false,
        p_comentario: 'no coincide',
        p_marcas: [{ hallazgo_id: 'h1', no_coincide: true, comentario: 'no lo veo' }],
        p_agregados: [{ foto_id: 'f2', tipo: 'golpe', zona_x: 0.1, zona_y: 0.1, zona_ancho: 0.2, zona_alto: 0.2, comentario: null }],
        p_max_rondas: 3,
      },
    });
    for (const data of [{ resultado: 'rechazado', repetida: false, con_correcciones: true }, { resultado: 'aceptado' }]) {
      expect(await code(crear(() => ({}), { hu15_responder_reporte: { data } }).repo.responderReporte('r1', 'u', { aceptar: true, comentario: null, marcas: [], agregados: [], maxRondas: 3 }))).toBe('NO_DISPONIBLE');
    }
  });

  it('ajustarReporte: devuelve el id de la versión nueva', async () => {
    const { repo, llamadasRpc } = crear(() => ({}), { hu15_ajustar_reporte: { data: { id: 'r2', repetida: false } } });
    expect(await repo.ajustarReporte('r1', 'u-cond')).toEqual({ reporteId: 'r2', repetida: false });
    expect(llamadasRpc[0]).toEqual({ nombre: 'hu15_ajustar_reporte', params: { p_reporte_id: 'r1', p_usuario: 'u-cond' } });
    expect(await code(crear(() => ({}), { hu15_ajustar_reporte: { data: { repetida: false } } }).repo.ajustarReporte('r1', 'u'))).toBe('NO_DISPONIBLE');
  });
});

describe('escrituras directas protegidas por los triggers', () => {
  it('auditarHallazgo: actualiza solo lo que se pidió y devuelve el hallazgo', async () => {
    const { repo, consultas } = crear(() => ({ data: filaHallazgo({ estado: 'confirmado', comentario: 'nota' }) }));
    const h = await repo.auditarHallazgo('h1', { estado: 'confirmado', comentario: 'nota' });
    expect(h).toMatchObject({ estado: 'confirmado', comentario: 'nota' });
    expect(consultas[0]!.tabla).toBe('reporte_hallazgos');
    expect(tiene(consultas[0]!, 'update', { estado: 'confirmado', comentario: 'nota' })).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'id', 'h1')).toBe(true);
    const soloComentario = crear(() => ({ data: filaHallazgo() }));
    await soloComentario.repo.auditarHallazgo('h1', { comentario: null });
    expect(tiene(soloComentario.consultas[0]!, 'update', { comentario: null })).toBe(true);
  });

  it('auditarHallazgo: sin nada que cambiar es un error de datos; un hallazgo que no existe es «no existe»', async () => {
    expect(await code(crear().repo.auditarHallazgo('h1', {}))).toBe('DATOS_INVALIDOS');
    expect(await code(crear(() => ({ data: null })).repo.auditarHallazgo('h1', { estado: 'confirmado' }))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('agregarHallazgoManual: inserta con origen conductor, estado agregado_a_mano y el autor del token', async () => {
    const { repo, consultas } = crear(() => ({ data: filaHallazgo({ origen: 'conductor', estado: 'agregado_a_mano', confianza: null, autor_id: 'u-cond', comentario: 'nota' }) }));
    const h = await repo.agregarHallazgoManual('r1', { fotoId: 'f1', tipo: 'golpe', zona: { x: 0.1, y: 0.2, ancho: 0.3, alto: 0.4 }, comentario: 'nota', autorId: 'u-cond' });
    expect(h).toMatchObject({ origen: 'conductor', estado: 'agregado_a_mano', autorId: 'u-cond' });
    expect(tiene(consultas[0]!, 'insert', {
      reporte_id: 'r1', foto_id: 'f1', tipo: 'golpe', zona_x: 0.1, zona_y: 0.2, zona_ancho: 0.3, zona_alto: 0.4, origen: 'conductor', estado: 'agregado_a_mano', comentario: 'nota', autor_id: 'u-cond',
    })).toBe(true);
  });

  it('agregarHallazgoManual: sin zona manda las 4 columnas en null', async () => {
    const { repo, consultas } = crear(() => ({ data: filaHallazgo({ origen: 'conductor', estado: 'agregado_a_mano', confianza: null }) }));
    await repo.agregarHallazgoManual('r1', { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: null, autorId: 'u' });
    expect(JSON.stringify(paso(consultas[0]!, 'insert')[0])).toContain('"zona_x":null,"zona_y":null,"zona_ancho":null,"zona_alto":null');
  });

  it('marcarVisto: pone la hora del SERVIDOR (nunca la del teléfono) y falla si el reporte no existe', async () => {
    const { repo, consultas } = crear(() => ({ data: { id: 'r1' } }));
    await repo.marcarVisto('r1');
    expect(tiene(consultas[0]!, 'update', { visto_conductor_at: AHORA.toISOString() })).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'id', 'r1')).toBe(true);
    expect(await code(crear(() => ({ data: null })).repo.marcarVisto('x'))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('liberarReclamo: solo mientras se genera (reclamado_at = NULL)', async () => {
    const { repo, consultas } = crear();
    await repo.liberarReclamo('r1');
    expect(tiene(consultas[0]!, 'update', { reclamado_at: null })).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'id', 'r1')).toBe(true);
    expect(tiene(consultas[0]!, 'eq', 'estado', 'generando')).toBe(true);
  });
});

describe('errores de la base → ErrorReporte (RH15-50, RH15-61)', () => {
  const conError = (sqlstate: string, hint?: string) => crear(() => ({}), { hu15_enviar_reporte: { error: { code: sqlstate, message: 'texto crudo de la base', hint } } });

  it.each([
    ['H1508', 'REPORTE_NO_ENCONTRADO'],
    ['H1503', 'REPORTE_NO_ADMITE_CAMBIOS'],
    ['H1506', 'HALLAZGOS_SIN_REVISAR'],
    ['H1507', 'INSPECCION_SIN_CERRAR'],
    ['H1509', 'FOTO_NO_CORRESPONDE'],
    ['23514', 'DATOS_INVALIDOS'],
  ])('%s → %s', async (sqlstate, esperado) => {
    expect(await code(conError(sqlstate).repo.enviarReporte('r1', 'u'))).toBe(esperado);
  });

  it('H1506 trae cuántos hallazgos faltan, del hint de la base', async () => {
    expect((await fallo(conError('H1506', '2').repo.enviarReporte('r1', 'u'))).getResponse()).toMatchObject({ pendientes: 2 });
  });

  it('un error de lectura también se traduce (una tabla que falla no es un 500)', async () => {
    expect(await code(crear(() => ({ error: { code: 'XX000', message: 'raro' } })).repo.obtenerReporte('r1'))).toBe('NO_DISPONIBLE');
    expect(await code(crear(() => ({ error: { code: 'H1508', message: 'x' } })).repo.marcarVisto('r1'))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('solo lo que NO se reconoce (503) se registra, y con la operación y el código: nunca el mensaje, los detalles ni los datos', async () => {
    const raro = crear(() => ({}), { hu15_enviar_reporte: { error: { code: 'XX000', message: 'select * from reportes where id = 123e4567 ruta secreta/foto.jpg', details: 'u-cond' } } });
    await fallo(raro.repo.enviarReporte('r1', 'u-cond'));
    expect(raro.logs).toEqual(['Reportes: enviarReporte falló (código XX000)']);
    expect(raro.logs.join(' ')).not.toMatch(/select|123e4567|secreta|u-cond/);
    const conocido = conError('H1503');
    await fallo(conocido.repo.enviarReporte('r1', 'u'));
    expect(conocido.logs).toEqual([]);
  });
});

describe('la llave de servicio solo hace lo que debe', () => {
  it('ningún método borra ni vacía nada: ni una sola operación «delete» (los reportes no se borran)', async () => {
    const todos = crear(() => ({ data: filaReporte() }), {
      hu15_crear_reporte: { data: { id: 'r1', estado: 'generando', version: 1, creado: true } },
      hu15_reclamar_reporte: { data: { reclamado: true, intentos: 1 } },
      hu15_agregar_hallazgos_ia: { data: { insertados: 0 } },
      hu15_terminar_analisis: { data: { estado: 'borrador_ia', repetida: false } },
      hu15_enviar_reporte: { data: { estado: 'enviado_cliente', repetida: false } },
      hu15_responder_reporte: { data: { resultado: 'aceptado', repetida: false, con_correcciones: false } },
      hu15_ajustar_reporte: { data: { id: 'r2', repetida: false } },
    });
    const intentar = (p: Promise<unknown>) => p.catch(() => undefined);
    await Promise.all([
      intentar(todos.repo.crearReporte('i1', true)),
      intentar(todos.repo.reclamarReporte('r1', 3, 300)),
      intentar(todos.repo.liberarReclamo('r1')),
      intentar(todos.repo.agregarHallazgosIa('r1', [], { llamadas: 0, tokens: 0, lotes: 0 })),
      intentar(todos.repo.terminarAnalisis('r1', { proveedor: null, modelo: null, versionPrompt: null, hash: null, motivoManual: null, parcial: false })),
      intentar(todos.repo.auditarHallazgo('h1', { estado: 'confirmado' })),
      intentar(todos.repo.agregarHallazgoManual('r1', { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: null, autorId: 'u' })),
      intentar(todos.repo.enviarReporte('r1', 'u')),
      intentar(todos.repo.responderReporte('r1', 'u', { aceptar: true, comentario: null, marcas: [], agregados: [], maxRondas: 3 })),
      intentar(todos.repo.ajustarReporte('r1', 'u')),
      intentar(todos.repo.marcarVisto('r1')),
    ]);
    const pasos = todos.consultas.flatMap((c) => c.pasos.map((p) => String(p[0])));
    expect(pasos).not.toContain('delete');
    expect(pasos).not.toContain('upsert');
  });

  it('solo toca las tablas que le corresponden', async () => {
    const tablas = new Set<string>();
    const { repo, consultas } = crear(() => ({ data: [] }));
    await Promise.all([repo.obtenerServicio('s'), repo.obtenerInspeccionInicial('s'), repo.listarFotosConfirmadas('i'), repo.obtenerReporteVigente('s'), repo.listarHallazgos('r'), repo.sumarTokensDelMes()].map((p) => p.catch(() => undefined)));
    for (const c of consultas) tablas.add(c.tabla);
    expect([...tablas].every((t) => ['servicios', 'conductores', 'clientes', 'inspecciones', 'inspeccion_fotos', 'reportes_estado_inicial', 'reporte_hallazgos'].includes(t))).toBe(true);
  });
});
