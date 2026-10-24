import { describe, expect, it } from 'vitest';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import { ConfirmarReporteUseCase } from './casos-de-uso.js';
import { ObtenerEstadoReporteUseCase, SenalCobroHu19, SenalCobroSql } from './senal-cobro.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from './casos-de-uso-validacion.js';
import { ErrorComparativo } from './errores-comparativo.js';

// HU19 · T54 · RH19-54, D17, CA 37 — El contrato con HU21 (design §12): la señal de cobro (`SenalCobroHu19`, implementada sobre `hu19_senal_cobro`) y `GET …/estado`.
// El cobro solo se habilita con el reporte VALIDADO o RESUELTO Y el vehículo ENTREGADO; el bypass del administrador es informativo y nunca lo cambia.
const SERV = 's1';
const COND: Actor = { rol: 'conductor', userId: 'conductor-de-s1' };
const CLI: Actor = { rol: 'cliente', userId: 'usuario-cliente-de-s1' };
const ADM: Actor = { rol: 'admin', userId: 'admin-1' };

async function armar(hasta: 'borrador' | 'confirmado' | 'validado' | 'desacuerdo' | 'resuelto') {
  const repo = new RepositorioComparativosEnMemoria();
  repo.sembrar({ id: SERV, angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
  repo.sembrarAdministrador(ADM.userId);
  const reporteId = (await repo.crearReporte(SERV, ['frontal'], false)).reporteId!;
  if (hasta !== 'borrador') {
    await repo.marcarAngulosSinDiferencias(reporteId, COND.userId);
    await new ConfirmarReporteUseCase(repo).execute(COND, SERV);
  }
  if (hasta === 'validado') await new ResponderReporteUseCase(repo).execute(CLI, SERV, { decision: 'validar' });
  if (hasta === 'desacuerdo' || hasta === 'resuelto') await new ResponderReporteUseCase(repo).execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'no' });
  if (hasta === 'resuelto') await new ResolverDesacuerdoUseCase(repo).execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' });
  return { repo, senal: new SenalCobroSql(repo), estado: new ObtenerEstadoReporteUseCase(repo) };
}

describe('SenalCobroHu19 (lo que consume HU21)', () => {
  it('es una clase abstracta que HU21 puede inyectar; la implementación lee solo la señal', async () => {
    const { senal } = await armar('borrador');
    expect(senal).toBeInstanceOf(SenalCobroHu19);
  });

  it('servicio inexistente o sin reporte: una señal «sin_reporte» y cobro deshabilitado (nunca error)', async () => {
    const { senal, repo } = await armar('borrador');
    repo.sembrar({ id: 'sin-reporte' });
    for (const id of ['sin-reporte', 'no-existe']) {
      expect(await senal.obtener(id)).toMatchObject({ servicioId: id, reporteEstado: 'sin_reporte', cobroHabilitado: false, vehiculoEntregadoAt: null, entregadoPorBypass: null });
    }
  });

  it('borrador y confirmado por el conductor: el cobro NO se habilita, aunque ya se haya entregado', async () => {
    for (const hasta of ['borrador', 'confirmado'] as const) {
      const { senal, repo } = await armar(hasta);
      repo.registrarEntrega(SERV, { rol: 'conductor' });
      const s = await senal.obtener(SERV);
      expect(s.reporteEstado).toBe(hasta === 'borrador' ? 'borrador_manual' : 'confirmado_conductor');
      expect(s.cobroHabilitado, hasta).toBe(false);
    }
  });

  it('con desacuerdo sin resolver: el cobro NO se habilita', async () => {
    const { senal, repo } = await armar('desacuerdo');
    repo.registrarEntrega(SERV, { rol: 'admin', conMotivo: true });
    expect(await senal.obtener(SERV)).toMatchObject({ reporteEstado: 'con_desacuerdo', cobroHabilitado: false, entregadoPorBypass: true });
  });

  it('validado SIN entrega: no se habilita; validado + entrega del conductor: se habilita y no es bypass', async () => {
    const { senal, repo } = await armar('validado');
    const antes = await senal.obtener(SERV);
    expect(antes).toMatchObject({ reporteEstado: 'validado_cliente', cobroHabilitado: false, vehiculoEntregadoAt: null });
    expect(antes.reporteResueltoAt).not.toBeNull();
    repo.registrarEntrega(SERV, { rol: 'conductor' });
    expect(await senal.obtener(SERV)).toMatchObject({ reporteEstado: 'validado_cliente', entregadoPorRol: 'conductor', entregadoPorBypass: false, cobroHabilitado: true });
  });

  it('resuelto + entregado: se habilita; el bypass del administrador queda marcado pero NO cambia el cobro', async () => {
    const { senal, repo } = await armar('resuelto');
    repo.registrarEntrega(SERV, { rol: 'admin', conMotivo: true });
    expect(await senal.obtener(SERV)).toMatchObject({ reporteEstado: 'resuelto_admin', entregadoPorRol: 'admin', entregadoPorBypass: true, cobroHabilitado: true });
  });

  it('el estado «servicio_finalizado» también cuenta como entregado', async () => {
    const { senal, repo } = await armar('validado');
    repo.registrarEntrega(SERV, { rol: 'conductor' });
    repo.moverServicio(SERV, 'servicio_finalizado');
    expect((await senal.obtener(SERV)).cobroHabilitado).toBe(true);
  });

  it('un servicio que NO está entregado ni finalizado no cobra, aunque haya una entrega vieja en el historial', async () => {
    const { senal, repo } = await armar('validado');
    repo.registrarEntrega(SERV, { rol: 'conductor' });
    repo.moverServicio(SERV, 'en_camino_regreso');
    expect((await senal.obtener(SERV)).cobroHabilitado).toBe(false);
  });
});

describe('ObtenerEstadoReporteUseCase (GET …/estado)', () => {
  it('devuelve solo estado, cobroHabilitado, entregadoPorBypass y validadoAt (ISO), sin datos del reporte', async () => {
    const { estado, repo } = await armar('validado');
    repo.registrarEntrega(SERV, { rol: 'conductor' });
    const r = await estado.execute(COND, SERV);
    expect(Object.keys(r).sort()).toEqual(['cobroHabilitado', 'entregadoPorBypass', 'estado', 'validadoAt']);
    expect(r).toMatchObject({ estado: 'validado_cliente', cobroHabilitado: true, entregadoPorBypass: false });
    expect(r.validadoAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('lo ven el conductor asignado, el cliente dueño y el administrador', async () => {
    const { estado } = await armar('validado');
    for (const actor of [COND, CLI, ADM]) expect((await estado.execute(actor, SERV)).estado, actor.rol).toBe('validado_cliente');
  });

  it('un ajeno o un servicio inexistente reciben el MISMO 404; un rol desconocido, 403', async () => {
    const { estado } = await armar('validado');
    const codigo = async (p: Promise<unknown>) => ((await p.catch((e: unknown) => e)) as ErrorComparativo).code;
    expect(await codigo(estado.execute({ rol: 'cliente', userId: 'otro' }, SERV))).toBe('NO_ENCONTRADO');
    expect(await codigo(estado.execute({ rol: 'conductor', userId: 'otro' }, SERV))).toBe('NO_ENCONTRADO');
    expect(await codigo(estado.execute(CLI, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await codigo(estado.execute({ rol: '', userId: 'x' }, SERV))).toBe('PROHIBIDO');
  });

  it('al CLIENTE un reporte en generación o borrador le aparece como «sin_reporte» (para él no existe todavía); al conductor, tal cual', async () => {
    const { estado } = await armar('borrador');
    expect((await estado.execute(CLI, SERV)).estado).toBe('sin_reporte');
    expect((await estado.execute(COND, SERV)).estado).toBe('borrador_manual');
    expect((await estado.execute(ADM, SERV)).estado).toBe('borrador_manual');
  });

  it('sin reporte: «sin_reporte», cobro deshabilitado y validadoAt nulo', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: SERV });
    expect(await new ObtenerEstadoReporteUseCase(repo).execute(COND, SERV)).toEqual({ estado: 'sin_reporte', cobroHabilitado: false, entregadoPorBypass: null, validadoAt: null });
  });
});
