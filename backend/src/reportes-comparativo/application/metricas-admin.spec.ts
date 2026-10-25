import { describe, expect, it } from 'vitest';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import { ConfirmarReporteUseCase, ObtenerReporteUseCase } from './casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from './casos-de-uso-validacion.js';
import { ColaComparativos } from './procesador-comparativos.service.js';

// HU19 · T56 · RH19-90, RH19-91 — El GET del administrador trae, además de la vista completa (valores de la IA y confianza), las MÉTRICAS del servicio
// (hu19_metricas_servicio): tiempos de respuesta y de resolución, y cuántas diferencias confirmó, corrigió, descartó o agregó el conductor. El cliente y el conductor NUNCA.
const SERV = 's1';
const COND: Actor = { rol: 'conductor', userId: 'conductor-de-s1' };
const CLI: Actor = { rol: 'cliente', userId: 'usuario-cliente-de-s1' };
const ADM: Actor = { rol: 'admin', userId: 'admin-1' };

class ColaNula extends ColaComparativos {
  encolar(): void {}
}

async function armar() {
  let ahora = new Date('2026-10-26T10:00:00Z');
  const repo = new RepositorioComparativosEnMemoria(() => ahora);
  repo.sembrar({ id: SERV, angulos: [{ angulo: 'frontal', resultado: 'comparable' }, { angulo: 'capo', resultado: 'comparable' }] });
  repo.sembrarAdministrador(ADM.userId);
  const reporteId = (await repo.crearReporte(SERV, ['frontal', 'capo'], true)).reporteId!;
  await repo.registrarAngulo(reporteId, 'frontal', [{ tipo: 'rayon', confianza: 0.9, descripcion: 'a' }, { tipo: 'golpe', confianza: 0.2, descripcion: 'b' }], { llamadas: 1, tokens: 5 }, 'h1');
  await repo.registrarAngulo(reporteId, 'capo', [], { llamadas: 1, tokens: 5 }, 'h2');
  await repo.terminarAnalisis(reporteId, { proveedor: 'p', modelo: 'm', versionPrompt: 'comparativo-v1', motivoManual: null });
  const [rayon, golpe] = await repo.listarDiferencias(reporteId);
  await repo.auditarDiferencia(rayon!.id, COND.userId, 'confirmar', {});
  await repo.auditarDiferencia(golpe!.id, COND.userId, 'descartar', {});
  await repo.agregarDiferencia(reporteId, 'capo', COND.userId, { tipo: 'abolladura' });
  await repo.marcarAngulosSinDiferencias(reporteId, COND.userId);
  await new ConfirmarReporteUseCase(repo).execute(COND, SERV);
  const avanzar = (segundos: number) => {
    ahora = new Date(ahora.getTime() + segundos * 1000);
  };
  return { repo, reporteId, rayonId: rayon!.id, avanzar, leer: new ObtenerReporteUseCase(repo, new ColaNula(), () => ahora) };
}

describe('métricas del administrador', () => {
  it('el administrador recibe las métricas con los conteos de lo que hizo el conductor', async () => {
    const t = await armar();
    const v = await t.leer.execute(ADM, SERV);
    expect(v.metricas).toMatchObject({
      segundosHastaRespuesta: null,
      segundosHastaResolucion: null,
      diferencias: { propuestasIa: 2, confirmadas: 1, corregidas: 0, descartadas: 1, agregadasAMano: 1, marcadasPorCliente: 0 },
    });
    // La vista completa del administrador sigue trayendo los valores de la IA y la confianza.
    expect(v.porcentajeIa).not.toBeUndefined();
    expect(v.angulos.flatMap((a) => a.diferencias).some((d) => typeof d.confianza === 'number')).toBe(true);
  });

  it('los tiempos de respuesta y de resolución se miden en segundos con la hora del servidor', async () => {
    const t = await armar();
    t.avanzar(600);
    await new ResponderReporteUseCase(t.repo).execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'no' });
    t.avanzar(1800);
    await new ResolverDesacuerdoUseCase(t.repo).execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' });
    const v = await t.leer.execute(ADM, SERV);
    expect(v.metricas).toMatchObject({ segundosHastaRespuesta: 600, segundosHastaResolucion: 1800 });
  });

  it('cuenta las diferencias que el cliente señaló al responder', async () => {
    const t = await armar();
    await new ResponderReporteUseCase(t.repo).execute(CLI, SERV, { decision: 'validar', marcas: [{ diferenciaId: t.rayonId, comentario: 'no coincide' }] });
    expect((await t.leer.execute(ADM, SERV)).metricas!.diferencias.marcadasPorCliente).toBe(1);
  });

  it('el cliente y el conductor NUNCA ven las métricas', async () => {
    const t = await armar();
    await new ResponderReporteUseCase(t.repo).execute(CLI, SERV, { decision: 'validar' });
    for (const actor of [CLI, COND]) {
      const v = await t.leer.execute(actor, SERV);
      expect('metricas' in v, actor.rol).toBe(false);
      expect(JSON.stringify(v), actor.rol).not.toMatch(/segundosHasta|metricas|propuestasIa/);
    }
  });
});
