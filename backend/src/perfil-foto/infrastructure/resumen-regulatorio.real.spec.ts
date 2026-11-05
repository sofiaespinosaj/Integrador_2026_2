import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConductorLeido } from '../domain/conductor-asignado.js';
import { TEXTOS_RESUMEN } from '../domain/textos-resumen.js';
import { ResumenRegulatorioReal, construirResumen } from './resumen-regulatorio.real.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// HU44 · D-14. Resumen REAL a partir de verificaciones_conductor: solo si la ÚLTIMA consulta de Policía, SIMIT y RUNT está aprobada.
const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;
const CONDUCTOR_ID = '77777777-7777-4777-8777-777777777777';
const conductor: ConductorLeido = { conductorId: CONDUCTOR_ID, userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'JUAN', apellido: 'MOLINA', estadoVerificacion: 'verificado', rostroVerificado: true };

const fila = (fuente: string, resultado: string, consultado_at: string | null) => ({ fuente, resultado, consultado_at });
const TRES_OK = [
  fila('policia', 'aprobado', '2026-10-12T15:00:00+00:00'),
  fila('simit', 'aprobado', '2026-10-12T15:05:00+00:00'),
  fila('runt', 'aprobado', '2026-10-12T15:10:00+00:00'),
];

describe('construirResumen (reglas puras)', () => {
  it('las tres fuentes aprobadas → resumen real con los textos únicos, sin rótulo de demostración y con la fecha más reciente', () => {
    expect(construirResumen(TRES_OK)).toEqual({
      items: [
        { fuente: 'antecedentes', ...TEXTOS_RESUMEN.antecedentes },
        { fuente: 'runt', ...TEXTOS_RESUMEN.runt },
        { fuente: 'simit', ...TEXTOS_RESUMEN.simit },
      ],
      pie: TEXTOS_RESUMEN.pie,
      verificadoAl: '2026-10-12T15:10:00.000Z',
      simulado: false,
    });
  });

  it.each([
    ['sin ninguna consulta', []],
    ['solo Policía', [fila('policia', 'aprobado', '2026-10-12T15:00:00Z')]],
    ['falta SIMIT', [TRES_OK[0], TRES_OK[2]]],
    ['falta RUNT', [TRES_OK[0], TRES_OK[1]]],
    ['falta Policía', [TRES_OK[1], TRES_OK[2]]],
  ])('%s → null (no se muestra nada)', (_n, filas) => {
    expect(construirResumen(filas)).toBeNull();
  });

  it.each(['policia', 'simit', 'runt'])('%s con hallazgos → null', (fuente) => {
    const filas = TRES_OK.map((f) => (f.fuente === fuente ? { ...f, resultado: 'con_hallazgos' } : f));
    expect(construirResumen(filas)).toBeNull();
  });

  it.each(['policia', 'simit', 'runt'])('%s con error de consulta → null', (fuente) => {
    const filas = TRES_OK.map((f) => (f.fuente === fuente ? { ...f, resultado: 'error_consulta' } : f));
    expect(construirResumen(filas)).toBeNull();
  });

  it('resultados desconocidos o vacíos → null', () => {
    for (const r of ['', 'pendiente', 'APROBADO', 'Aprobado']) {
      expect(construirResumen(TRES_OK.map((f) => (f.fuente === 'runt' ? { ...f, resultado: r } : f)))).toBeNull();
    }
  });

  it('la ÚLTIMA consulta de cada fuente decide: una con hallazgos NUEVA reemplaza a una aprobada anterior', () => {
    const filas = [...TRES_OK, fila('simit', 'con_hallazgos', '2026-11-01T10:00:00Z')];
    expect(construirResumen(filas)).toBeNull();
  });

  it('y una aprobada NUEVA reemplaza a una con hallazgos anterior', () => {
    const filas = [fila('simit', 'con_hallazgos', '2026-09-01T10:00:00Z'), ...TRES_OK];
    const r = construirResumen(filas);
    expect(r).not.toBeNull();
    expect(r?.verificadoAl).toBe('2026-10-12T15:10:00.000Z');
  });

  it('no depende del orden en que lleguen las filas', () => {
    const filas = [fila('simit', 'con_hallazgos', '2026-11-01T10:00:00Z'), ...TRES_OK];
    expect(construirResumen([...filas].reverse())).toBeNull();
    expect(construirResumen(filas)).toBeNull();
    const ok = construirResumen([...TRES_OK].reverse());
    expect(ok?.simulado).toBe(false);
  });

  it('verificadoAl es la más reciente de las TRES últimas (no de consultas viejas)', () => {
    const filas = [...TRES_OK, fila('policia', 'aprobado', '2026-12-31T00:00:00Z')];
    expect(construirResumen(filas)?.verificadoAl).toBe('2026-12-31T00:00:00.000Z');
    const viejas = [...TRES_OK, fila('policia', 'con_hallazgos', '2026-01-01T00:00:00Z')];
    expect(construirResumen(viejas)?.verificadoAl).toBe('2026-10-12T15:10:00.000Z');
  });

  it('fechas inválidas o ausentes: el resumen sale igual (están aprobadas) pero sin fecha inventada', () => {
    const r = construirResumen(TRES_OK.map((f) => ({ ...f, consultado_at: f.fuente === 'runt' ? 'no es fecha' : null })));
    expect(r).not.toBeNull();
    expect(r?.verificadoAl).toBeNull();
  });

  it('una fecha válida gana a una inválida de la misma fuente', () => {
    const filas = [fila('runt', 'con_hallazgos', null), ...TRES_OK];
    expect(construirResumen(filas)?.simulado).toBe(false);
  });

  it('fuentes que no son de este resumen se ignoran (no cuentan ni estorban)', () => {
    const r = construirResumen([...TRES_OK, fila('otra_fuente', 'con_hallazgos', '2027-01-01T00:00:00Z'), fila('licencia', 'error_consulta', '2027-01-01T00:00:00Z')]);
    expect(r?.simulado).toBe(false);
    expect(r?.verificadoAl).toBe('2026-10-12T15:10:00.000Z');
  });

  it.each([[null], [undefined], ['texto'], [5], [{}], [{ fuente: 5, resultado: 'aprobado' }], [{ fuente: 'runt' }]])('una fila mal formada (%j) no rompe ni cuenta como aprobada', (rara) => {
    expect(construirResumen([rara, ...TRES_OK.filter((f) => f.fuente !== 'runt')])).toBeNull();
    expect(construirResumen([rara, ...TRES_OK])?.simulado).toBe(false);
  });

  it('nunca devuelve datos de las consultas: solo los textos únicos', () => {
    const texto = JSON.stringify(construirResumen(TRES_OK));
    expect(texto).not.toMatch(/detalle|evidencia|cedula|policia|aprobado/i);
  });
});

describe('ResumenRegulatorioReal (lectura de la base)', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  function montar(resultado: { data?: unknown; error?: unknown }) {
    const llamadas = { from: '', select: '', eq: [] as [string, unknown][], order: [] as unknown[], limit: 0 };
    const cadena = {
      select: vi.fn((c: string) => ((llamadas.select = c), cadena)),
      eq: vi.fn((k: string, v: unknown) => (llamadas.eq.push([k, v]), cadena)),
      order: vi.fn((...a: unknown[]) => ((llamadas.order = a), cadena)),
      limit: vi.fn(async (n: number) => ((llamadas.limit = n), { data: null, error: null, ...resultado })),
    };
    const from = vi.fn((t: string) => ((llamadas.from = t), cadena));
    vi.mocked(createClient).mockReturnValue({ from } as never);
    return { llamadas, real: new ResumenRegulatorioReal(config) };
  }

  it('consulta verificaciones_conductor del conductor pedido, solo con las columnas necesarias, la más reciente primero', async () => {
    const m = montar({ data: TRES_OK });
    const r = await m.real.obtener(conductor);
    expect(r?.simulado).toBe(false);
    expect(m.llamadas.from).toBe('verificaciones_conductor');
    expect(m.llamadas.select).toBe('fuente, resultado, consultado_at');
    expect(m.llamadas.eq).toEqual([['conductor_id', CONDUCTOR_ID]]);
    expect(m.llamadas.order).toEqual(['consultado_at', { ascending: false }]);
    expect(m.llamadas.limit).toBeGreaterThan(0);
  });

  it('un conductor sin consultas → null', async () => {
    expect(await montar({ data: [] }).real.obtener(conductor)).toBeNull();
    expect(await montar({ data: null }).real.obtener(conductor)).toBeNull();
  });

  it('un error de la base se propaga (quien llama entrega sin resumen) y el registro no trae texto de la base ni el id', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const m = montar({ error: { code: '42501', message: `permission denied ${CONDUCTOR_ID}` } });
    await expect(m.real.obtener(conductor)).rejects.toThrow('No se pudo leer las verificaciones');
    const texto = registro.mock.calls.map((c) => String(c[0])).join(' ');
    expect(texto).toContain('42501');
    expect(texto).not.toContain('permission denied');
    expect(texto).not.toContain(CONDUCTOR_ID);
  });
});
