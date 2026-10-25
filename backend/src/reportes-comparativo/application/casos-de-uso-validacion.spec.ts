import { beforeEach, describe, expect, it } from 'vitest';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import { ConfirmarReporteUseCase } from './casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from './casos-de-uso-validacion.js';
import { ErrorComparativo } from './errores-comparativo.js';
import { NotificadorComparativo, type NotificacionComparativaNueva } from './notificador-comparativo.js';

// HU19 · T53 · RH19-45 a RH19-48, CA 28 a 31 — Responder (cliente) y resolver (administrador). Contra el repositorio en memoria, que replica las reglas de las funciones
// hu19_responder_reporte y hu19_resolver_desacuerdo.
const SERV = 's1';
const COND: Actor = { rol: 'conductor', userId: 'conductor-de-s1' };
const CLI: Actor = { rol: 'cliente', userId: 'usuario-cliente-de-s1' };
const CLI_AJENO: Actor = { rol: 'cliente', userId: 'otro-cliente' };
const COND_AJENO: Actor = { rol: 'conductor', userId: 'otro-conductor' };
const ADM: Actor = { rol: 'admin', userId: 'admin-1' };

class Guarda extends NotificadorComparativo {
  guardadas: NotificacionComparativaNueva[] = [];
  falla = false;
  async notificar(n: NotificacionComparativaNueva): Promise<void> {
    if (this.falla) throw new Error('la base no responde');
    this.guardadas.push(n);
  }
}

async function armar(opciones: { confirmar?: boolean } = {}) {
  const repo = new RepositorioComparativosEnMemoria();
  repo.sembrar({
    id: SERV,
    angulos: [{ angulo: 'frontal', resultado: 'comparable' }, { angulo: 'capo', resultado: 'comparable' }],
  });
  repo.sembrarAdministrador(ADM.userId);
  const notificador = new Guarda();
  const reporteId = (await repo.crearReporte(SERV, ['frontal', 'capo'], false)).reporteId!;
  const dif = await repo.agregarDiferencia(reporteId, 'capo', COND.userId, { tipo: 'golpe', comentario: 'golpe del conductor' });
  if (opciones.confirmar !== false) {
    await repo.marcarAngulosSinDiferencias(reporteId, COND.userId);
    await new ConfirmarReporteUseCase(repo, notificador).execute(COND, SERV);
  }
  return {
    repo,
    notificador,
    reporteId,
    diferenciaId: dif.id,
    responder: new ResponderReporteUseCase(repo, notificador),
    resolver: new ResolverDesacuerdoUseCase(repo, notificador),
  };
}

const codigo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
    return 'OK';
  } catch (e) {
    return e instanceof ErrorComparativo ? e.code : `otro: ${String(e)}`;
  }
};

describe('ConfirmarReporteUseCase avisa al cliente', () => {
  it('al confirmar por primera vez, notifica al CLIENTE (comparativo_confirmado); al repetir, no', async () => {
    const t = await armar();
    expect(t.notificador.guardadas).toHaveLength(1);
    expect(t.notificador.guardadas[0]).toMatchObject({ tipo: 'comparativo_confirmado', userId: CLI.userId, servicioId: SERV, ruta: `/servicios/${SERV}/reporte-final` });
    await new ConfirmarReporteUseCase(t.repo, t.notificador).execute(COND, SERV);
    expect(t.notificador.guardadas).toHaveLength(1);
  });

  it('si la notificación falla, la confirmación sigue siendo correcta', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: SERV, angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
    await repo.crearReporte(SERV, ['frontal'], false);
    await repo.marcarAngulosSinDiferencias((await repo.obtenerReporteDeServicio(SERV))!.id, COND.userId);
    const n = new Guarda();
    n.falla = true;
    const r = await new ConfirmarReporteUseCase(repo, n).execute(COND, SERV);
    expect(r.repetida).toBe(false);
    expect((await repo.obtenerReporteDeServicio(SERV))!.estado).toBe('confirmado_conductor');
  });
});

describe('ResponderReporteUseCase · acceso', () => {
  let t: Awaited<ReturnType<typeof armar>>;
  beforeEach(async () => {
    t = await armar();
  });

  it('un cliente ajeno recibe el MISMO 404 que un servicio inexistente', async () => {
    const ajeno = await codigo(t.responder.execute(CLI_AJENO, SERV, { decision: 'validar' }));
    const inexistente = await codigo(t.responder.execute(CLI, 'no-existe', { decision: 'validar' }));
    expect(ajeno).toBe('NO_ENCONTRADO');
    expect(inexistente).toBe('NO_ENCONTRADO');
  });

  it('el conductor del servicio y el administrador reciben 403 (rol equivocado); el conductor ajeno, 404', async () => {
    expect(await codigo(t.responder.execute(COND, SERV, { decision: 'validar' }))).toBe('PROHIBIDO');
    expect(await codigo(t.responder.execute(ADM, SERV, { decision: 'validar' }))).toBe('PROHIBIDO');
    expect(await codigo(t.responder.execute(COND_AJENO, SERV, { decision: 'validar' }))).toBe('NO_ENCONTRADO');
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('confirmado_conductor');
  });

  it('un borrador es inexistente para el cliente (404, no revela que está en curso)', async () => {
    const b = await armar({ confirmar: false });
    expect(await codigo(b.responder.execute(CLI, SERV, { decision: 'validar' }))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('sin reporte todavía: 404', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: SERV });
    expect(await codigo(new ResponderReporteUseCase(repo, new Guarda()).execute(CLI, SERV, { decision: 'validar' }))).toBe('REPORTE_NO_ENCONTRADO');
  });
});

describe('ResponderReporteUseCase · entrada', () => {
  let t: Awaited<ReturnType<typeof armar>>;
  beforeEach(async () => {
    t = await armar();
  });

  it('decisión ausente, desconocida o no texto → 400', async () => {
    for (const decision of [undefined, null, 'aprobar', 7, {}, '']) {
      expect(await codigo(t.responder.execute(CLI, SERV, { decision }))).toBe('DATOS_INVALIDOS');
    }
  });

  it('el desacuerdo exige un comentario con texto → 400 DESACUERDO_SIN_COMENTARIO', async () => {
    for (const comentario of [undefined, null, '', '   ', '<>[]']) {
      expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario }))).toBe('DESACUERDO_SIN_COMENTARIO');
    }
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('confirmado_conductor');
  });

  it('el comentario no es texto → 400; se sanea y se recorta a 500', async () => {
    expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'validar', comentario: 5 }))).toBe('DATOS_INVALIDOS');
    await t.responder.execute(CLI, SERV, { decision: 'validar', comentario: `  visita https://malo.example <b>${'x'.repeat(600)}  ` });
    const guardado = (await t.repo.obtenerReporteDeServicio(SERV))!.comentarioCliente!;
    expect(guardado.length).toBeLessThanOrEqual(500);
    expect(guardado).not.toMatch(/https?:|<|>/);
  });

  it('las marcas deben ser un arreglo de objetos con un id válido; sin repetidos y con tope', async () => {
    const id = t.diferenciaId;
    for (const marcas of ['x', {}, [1], [{}], [{ diferenciaId: 'no-uuid' }], [{ diferenciaId: id }, { diferenciaId: id }]]) {
      expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'validar', marcas }))).toBe('DATOS_INVALIDOS');
    }
    const demasiadas = Array.from({ length: 51 }, (_, i) => ({ diferenciaId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }));
    expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'validar', marcas: demasiadas }))).toBe('DATOS_INVALIDOS');
    expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'validar', marcas: [{ diferenciaId: id, comentario: 5 }] }))).toBe('DATOS_INVALIDOS');
  });

  it('una marca de una diferencia que no es de este reporte → 400 y no cambia nada', async () => {
    const r = await codigo(t.responder.execute(CLI, SERV, { decision: 'validar', marcas: [{ diferenciaId: '00000000-0000-4000-8000-000000000999' }] }));
    expect(r).toBe('ANGULO_NO_CORRESPONDE');
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('confirmado_conductor');
  });
});

describe('ResponderReporteUseCase · validar', () => {
  it('valida con observaciones y una marca: estado, con_observaciones y aviso al conductor', async () => {
    const t = await armar();
    const r = await t.responder.execute(CLI, SERV, { decision: 'validar', comentario: 'Todo bien salvo el golpe', marcas: [{ diferenciaId: t.diferenciaId, comentario: 'No lo vi así' }] });
    expect(r).toEqual({ estado: 'validado_cliente', repetida: false, conObservaciones: true });
    const reporte = (await t.repo.obtenerReporteDeServicio(SERV))!;
    expect(reporte).toMatchObject({ estado: 'validado_cliente', comentarioCliente: 'Todo bien salvo el golpe', conObservaciones: true });
    expect(reporte.respondidoAt).not.toBeNull();
    const dif = (await t.repo.listarDiferencias(t.reporteId)).find((d) => d.id === t.diferenciaId)!;
    expect(dif).toMatchObject({ marcaCliente: true, comentarioCliente: 'No lo vi así' });
    const aviso = t.notificador.guardadas.at(-1)!;
    expect(aviso).toMatchObject({ tipo: 'comparativo_validado', userId: COND.userId, ruta: `/reporte-comparativo/${SERV}` });
    expect(aviso.texto).toMatch(/observaciones/);
  });

  it('valida sin observaciones: el aviso no habla de observaciones', async () => {
    const t = await armar();
    const r = await t.responder.execute(CLI, SERV, { decision: 'validar' });
    expect(r).toEqual({ estado: 'validado_cliente', repetida: false, conObservaciones: false });
    expect(t.notificador.guardadas.at(-1)!.texto).not.toMatch(/observaciones/);
  });

  it('es idempotente: repetir NO cambia nada ni vuelve a avisar', async () => {
    const t = await armar();
    await t.responder.execute(CLI, SERV, { decision: 'validar', comentario: 'primero' });
    const antes = t.notificador.guardadas.length;
    const respondidoAt = (await t.repo.obtenerReporteDeServicio(SERV))!.respondidoAt;
    const r = await t.responder.execute(CLI, SERV, { decision: 'validar', comentario: 'segundo texto distinto' });
    expect(r.repetida).toBe(true);
    expect(t.notificador.guardadas).toHaveLength(antes);
    expect((await t.repo.obtenerReporteDeServicio(SERV))).toMatchObject({ comentarioCliente: 'primero', respondidoAt });
  });

  it('otra decisión distinta después → 409 DECISION_YA_REGISTRADA', async () => {
    const t = await armar();
    await t.responder.execute(CLI, SERV, { decision: 'validar' });
    expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'ahora no' }))).toBe('DECISION_YA_REGISTRADA');
  });

  it('si la notificación falla, la respuesta sigue siendo correcta', async () => {
    const t = await armar();
    t.notificador.falla = true;
    const r = await t.responder.execute(CLI, SERV, { decision: 'validar' });
    expect(r.estado).toBe('validado_cliente');
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('validado_cliente');
  });
});

describe('ResponderReporteUseCase · desacuerdo', () => {
  it('queda con_desacuerdo, escalado, con el comentario, y avisa al conductor', async () => {
    const t = await armar();
    const r = await t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'No estoy de acuerdo con el golpe' });
    expect(r).toEqual({ estado: 'con_desacuerdo', repetida: false, conObservaciones: true });
    const reporte = (await t.repo.obtenerReporteDeServicio(SERV))!;
    expect(reporte).toMatchObject({ estado: 'con_desacuerdo', comentarioCliente: 'No estoy de acuerdo con el golpe' });
    expect(reporte.escaladoAt).not.toBeNull();
    expect(t.notificador.guardadas.at(-1)).toMatchObject({ tipo: 'comparativo_desacuerdo', userId: COND.userId });
  });

  it('es idempotente y validar después → 409', async () => {
    const t = await armar();
    await t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'no' });
    const n = t.notificador.guardadas.length;
    expect((await t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'otra vez' })).repetida).toBe(true);
    expect(t.notificador.guardadas).toHaveLength(n);
    expect(await codigo(t.responder.execute(CLI, SERV, { decision: 'validar' }))).toBe('DECISION_YA_REGISTRADA');
  });
});

describe('ResolverDesacuerdoUseCase', () => {
  async function conDesacuerdo() {
    const t = await armar();
    await t.responder.execute(CLI, SERV, { decision: 'desacuerdo', comentario: 'No estoy de acuerdo' });
    return t;
  }

  it('solo el administrador: el cliente y el conductor del servicio reciben 403; un ajeno, 404', async () => {
    const t = await conDesacuerdo();
    const motivo = 'Revisadas las fotos con ambas partes';
    expect(await codigo(t.resolver.execute(CLI, SERV, { motivo }))).toBe('PROHIBIDO');
    expect(await codigo(t.resolver.execute(COND, SERV, { motivo }))).toBe('PROHIBIDO');
    expect(await codigo(t.resolver.execute(CLI_AJENO, SERV, { motivo }))).toBe('NO_ENCONTRADO');
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('con_desacuerdo');
  });

  it('motivo ausente, no texto o de menos de 10 caracteres → 400 MOTIVO_CORTO / DATOS_INVALIDOS', async () => {
    const t = await conDesacuerdo();
    for (const motivo of [undefined, null, '', 'corto', '   nueve   ']) {
      expect(await codigo(t.resolver.execute(ADM, SERV, { motivo }))).toBe('MOTIVO_CORTO');
    }
    expect(await codigo(t.resolver.execute(ADM, SERV, { motivo: 42 }))).toBe('DATOS_INVALIDOS');
  });

  it('resuelve: estado, quién, motivo saneado (≤ 500) y aviso a cliente y conductor', async () => {
    const t = await conDesacuerdo();
    const antes = t.notificador.guardadas.length;
    const r = await t.resolver.execute(ADM, SERV, { motivo: `  Resuelto tras revisar las fotos <b>${'x'.repeat(600)}  ` });
    expect(r).toEqual({ estado: 'resuelto_admin', repetida: false });
    const reporte = (await t.repo.obtenerReporteDeServicio(SERV))!;
    expect(reporte.estado).toBe('resuelto_admin');
    expect(reporte.resueltoAt).not.toBeNull();
    expect(reporte.motivoResolucion!.length).toBeLessThanOrEqual(500);
    expect(reporte.motivoResolucion).not.toMatch(/[<>]/);
    const avisos = t.notificador.guardadas.slice(antes);
    expect(avisos.map((a) => [a.tipo, a.userId]).sort()).toEqual([['comparativo_resuelto', CLI.userId], ['comparativo_resuelto', COND.userId]].sort());
  });

  it('es idempotente: repetir no cambia el motivo ni vuelve a avisar', async () => {
    const t = await conDesacuerdo();
    await t.resolver.execute(ADM, SERV, { motivo: 'Primer motivo suficientemente largo' });
    const n = t.notificador.guardadas.length;
    const r = await t.resolver.execute(ADM, SERV, { motivo: 'Otro motivo distinto pero largo' });
    expect(r.repetida).toBe(true);
    expect(t.notificador.guardadas).toHaveLength(n);
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.motivoResolucion).toBe('Primer motivo suficientemente largo');
  });

  it('solo se resuelve un desacuerdo: reporte confirmado o validado → 409; sin reporte → 404', async () => {
    const t = await armar();
    expect(await codigo(t.resolver.execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    await t.responder.execute(CLI, SERV, { decision: 'validar' });
    expect(await codigo(t.resolver.execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: SERV });
    expect(await codigo(new ResolverDesacuerdoUseCase(repo, new Guarda()).execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' }))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('un «administrador» que no existe en la tabla de administradores → 403 (la base responde H1910) y no cambia nada', async () => {
    const t = await conDesacuerdo();
    expect(await codigo(t.resolver.execute({ rol: 'admin', userId: 'impostor' }, SERV, { motivo: 'Motivo suficientemente largo' }))).toBe('PROHIBIDO');
    expect((await t.repo.obtenerReporteDeServicio(SERV))!.estado).toBe('con_desacuerdo');
  });

  it('si la notificación falla, la resolución sigue siendo correcta', async () => {
    const t = await conDesacuerdo();
    t.notificador.falla = true;
    expect((await t.resolver.execute(ADM, SERV, { motivo: 'Motivo suficientemente largo' })).estado).toBe('resuelto_admin');
  });
});
