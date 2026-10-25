import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { SupabaseAdminDashboardRepositorio } from './supabase-admin-dashboard.repositorio.js';

// HU19 (hallazgo de auditoría): un desacuerdo del cliente con el reporte COMPARATIVO queda escalado y el administrador tiene que enterarse. La alerta «reporte_escalado» del
// panel (HU26) ya mostraba los escalados del reporte INICIAL (HU15); ahora suma los del comparativo. Se prueba con una base simulada que registra qué se le pregunta.
type Llamada = { tabla: string; columnas: string; not: unknown[][]; eq: unknown[][]; limit: number | null };

function repositorioConBase(filasPorTabla: Record<string, unknown[]>) {
  const llamadas: Llamada[] = [];
  const base = {
    from: (tabla: string) => ({
      select: (columnas: string) => {
        const llamada: Llamada = { tabla, columnas, not: [], eq: [], limit: null };
        llamadas.push(llamada);
        const q = Promise.resolve({ data: filasPorTabla[tabla] ?? [], error: null }) as Promise<unknown> & Record<'not' | 'eq' | 'order' | 'limit', (...a: unknown[]) => unknown>;
        q.not = (...a) => (llamada.not.push(a), q);
        q.eq = (...a) => (llamada.eq.push(a), q);
        q.order = () => q;
        q.limit = (n) => ((llamada.limit = n as number), q);
        return q;
      },
    }),
  };
  const config = { getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://prueba.invalid' : 'llave-de-prueba') } as unknown as ConfigService;
  const mockCrypto = {} as any;
  const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto);
  (repo as unknown as { db: unknown }).db = base;
  return { repo, llamadas };
}

describe('HU26 + HU19 · alertasReportesEscalados', () => {
  it('suma los desacuerdos del reporte comparativo a los escalados del reporte inicial, del más reciente al más antiguo', async () => {
    const { repo } = repositorioConBase({
      reportes_estado_inicial: [{ id: 'r1', servicio_id: 'serv-inicial', estado: 'con_discrepancia', ronda: 2, escalado_at: '2026-10-20T10:00:00Z' }],
      reportes_comparativos: [{ id: 'c1', servicio_id: 'serv-comparativo', estado: 'con_desacuerdo', escalado_at: '2026-10-24T09:00:00Z' }],
    });
    const alertas = await repo.alertasReportesEscalados();
    expect(alertas.map((a) => a.servicioId)).toEqual(['serv-comparativo', 'serv-inicial']);
    expect(alertas[0]).toMatchObject({ tipo: 'reporte_escalado', severidad: 'alta', detectadaAt: '2026-10-24T09:00:00Z', conductorId: null, destino: 'detalle_servicio' });
    expect(alertas[0]!.motivo).toMatch(/comparativo/i);
    expect(alertas[0]!.motivo).toMatch(/administrador/i);
    expect(alertas[1]!.motivo).toMatch(/ronda 2/);
  });

  it('del comparativo solo pregunta por los desacuerdos escalados y sin resolver (con_desacuerdo y escalado_at)', async () => {
    const { repo, llamadas } = repositorioConBase({});
    await repo.alertasReportesEscalados();
    const c = llamadas.find((l) => l.tabla === 'reportes_comparativos')!;
    expect(c).toBeDefined();
    expect(c.not).toContainEqual(['escalado_at', 'is', null]);
    expect(c.eq).toContainEqual(['estado', 'con_desacuerdo']);
    expect(c.limit).toBe(100);
    expect(c.columnas).not.toMatch(/comentario|motivo_resolucion/);
  });

  it('sin escalados en ninguno de los dos reportes no hay alertas', async () => {
    const { repo } = repositorioConBase({});
    await expect(repo.alertasReportesEscalados()).resolves.toEqual([]);
  });

  it('un error al leer el comparativo se propaga con solo el código de la base', async () => {
    const { repo } = repositorioConBase({});
    (repo as unknown as { db: unknown }).db = {
      from: (tabla: string) => ({
        select: () => {
          const resultado = tabla === 'reportes_comparativos' ? { data: null, error: { code: '42P01' } } : { data: [], error: null };
          const q = Promise.resolve(resultado) as Promise<unknown> & Record<'not' | 'eq' | 'order' | 'limit', () => unknown>;
          q.not = q.eq = q.order = q.limit = () => q;
          return q;
        },
      }),
    };
    await expect(repo.alertasReportesEscalados()).rejects.toThrow('42P01');
  });
});
