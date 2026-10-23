import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';
import { ANGULOS_COMPARATIVO } from '../domain/angulos.js';
import { iaPermitidaParaCliente, leerPoliticaIaPorCuenta } from '../domain/ia-por-cuenta.js';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import {
  AgregarDiferenciaUseCase,
  AuditarDiferenciaUseCase,
  ConfirmarReporteUseCase,
  CrearReporteUseCase,
  MarcarAnguloUseCase,
  MarcarSinDiferenciasUseCase,
  ObtenerReporteUseCase,
  ObtenerUrlFotoUseCase,
} from './casos-de-uso.js';
import { DecisionIaPorServicio } from './decision-ia-por-servicio.js';
import { ColaComparativos } from './procesador-comparativos.service.js';

const SERV = 's1';
const COND: Actor = { rol: 'conductor', userId: 'conductor-de-s1' };
const AJENO: Actor = { rol: 'conductor', userId: 'otro' };
const CLI: Actor = { rol: 'cliente', userId: 'usuario-cliente-de-s1' };
const ADM: Actor = { rol: 'admin', userId: 'adm' };
const CLIENTE_ID = '11111111-1111-4111-8111-111111111111';
const UUID_H = '33333333-3333-4333-8333-333333333333';

class ColaSimulada extends ColaComparativos {
  encolados: string[] = [];
  encolar(id: string): void {
    this.encolados.push(id);
  }
}

class AlmacenSimulado extends AlmacenFotos {
  firmadas: Array<[string, number]> = [];
  falla = false;
  async subir(): Promise<void> {}
  async borrar(): Promise<void> {}
  async firmar(ruta: string, segundos: number): Promise<string> {
    if (this.falla) throw new Error(`falló con ${ruta}`);
    this.firmadas.push([ruta, segundos]);
    return `https://storage.invalido.test/${ruta}?token=x`;
  }
}

let repo: RepositorioComparativosEnMemoria;
let cola: ColaSimulada;
const decision = (activo: boolean, lista: string | undefined) => {
  const p = leerPoliticaIaPorCuenta(lista);
  return new DecisionIaPorServicio({ activo }, (id) => iaPermitidaParaCliente(p, id));
};
const code = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return 'OK';
  } catch (e) {
    return (e as { code?: string }).code ?? 'otro';
  }
};

beforeEach(() => {
  repo = new RepositorioComparativosEnMemoria();
  cola = new ColaSimulada();
  repo.sembrar({
    id: SERV,
    clienteId: CLIENTE_ID,
    angulos: [
      { angulo: 'frontal', resultado: 'comparable' }, { angulo: 'capo', resultado: 'comparable' },
      { angulo: 'tablero', resultado: 'no_comparable', excepcionMotivo: 'acceso_bloqueado' },
    ],
    hallazgosIniciales: [{ id: UUID_H, angulo: 'frontal', tipo: 'rayon' }],
  });
});

const crear = (ia = false, lista?: string) => new CrearReporteUseCase(repo, decision(ia, lista), cola);

describe('CrearReporteUseCase (POST)', () => {
  it('crea el reporte, encola el análisis si la IA aplica y es idempotente', async () => {
    const uc = crear(true, '*');
    expect(await uc.execute(COND, SERV)).toEqual({ creado: true });
    expect(await uc.execute(COND, SERV)).toEqual({ creado: false });
    expect((await repo.obtenerReporteDeServicio(SERV))).toMatchObject({ estado: 'generando', generadoPor: 'ia' });
    expect(cola.encolados.length).toBeGreaterThanOrEqual(1);
    expect(new Set(cola.encolados).size).toBe(1);
    expect((await repo.listarAngulos((await repo.obtenerReporteDeServicio(SERV))!.id))).toHaveLength(3);
  });

  it('con la IA apagada, o fuera de la lista de clientes, nace manual y no encola nada', async () => {
    for (const [activo, lista] of [[false, '*'], [true, undefined], [true, '22222222-2222-4222-8222-222222222222']] as const) {
      repo = new RepositorioComparativosEnMemoria();
      cola = new ColaSimulada();
      repo.sembrar({ id: SERV, clienteId: CLIENTE_ID, angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
      await new CrearReporteUseCase(repo, decision(activo, lista), cola).execute(COND, SERV);
      expect(await repo.obtenerReporteDeServicio(SERV)).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'ia_apagada' });
      expect(cola.encolados).toEqual([]);
    }
  });

  it('sin la final cerrada responde «sin comparación» (409) y NO crea nada', async () => {
    repo.sembrar({ id: 'sin-final', finalCerrada: false });
    expect(await code(() => crear().execute({ rol: 'conductor', userId: 'conductor-de-sin-final' }, 'sin-final'))).toBe('SIN_COMPARACION');
    expect(await repo.obtenerReporteDeServicio('sin-final')).toBeNull();
  });

  it('fuera de en_camino_regreso es 409 si no hay reporte; si ya hay, lo devuelve', async () => {
    repo.moverServicio(SERV, 'lavado_terminado');
    expect(await code(() => crear().execute(COND, SERV))).toBe('ESTADO_SERVICIO_INVALIDO');
    repo.moverServicio(SERV, 'en_camino_regreso');
    await crear().execute(COND, SERV);
    repo.moverServicio(SERV, 'vehiculo_entregado');
    expect(await crear().execute(COND, SERV)).toEqual({ creado: false });
  });

  it('acceso: el conductor ajeno y el inexistente, 404; el cliente y el administrador, 403', async () => {
    expect(await code(() => crear().execute(AJENO, SERV))).toBe('NO_ENCONTRADO');
    expect(await code(() => crear().execute(COND, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await code(() => crear().execute(CLI, SERV))).toBe('PROHIBIDO');
    expect(await code(() => crear().execute(ADM, SERV))).toBe('PROHIBIDO');
  });
});

describe('ObtenerReporteUseCase (GET): la lectura NO crea el reporte', () => {
  const obtener = () => new ObtenerReporteUseCase(repo, cola, () => new Date('2026-10-23T12:00:00Z'));

  it('sin reporte es 404 para los tres roles y no se crea nada', async () => {
    for (const actor of [COND, CLI, ADM]) expect(await code(() => obtener().execute(actor, SERV))).toBe('REPORTE_NO_ENCONTRADO');
    expect(repo.llamadasDeCreacion).toEqual([]);
    expect(await repo.obtenerReporteDeServicio(SERV)).toBeNull();
  });

  it('el cliente no ve el borrador (mismo 404 que si no existiera) y desde la confirmación, sí', async () => {
    await crear().execute(COND, SERV);
    const reporte = (await repo.obtenerReporteDeServicio(SERV))!;
    expect(await code(() => obtener().execute(CLI, SERV))).toBe('REPORTE_NO_ENCONTRADO');
    expect((await obtener().execute(COND, SERV)).estado).toBe('borrador_manual');
    await repo.agregarDiferencia(reporte.id, 'frontal', COND.userId, { tipo: 'rayon' });
    await repo.marcarAngulo(reporte.id, 'capo', COND.userId, 'igual');
    await repo.confirmarReporte(reporte.id, COND.userId);
    const vista = await obtener().execute(CLI, SERV);
    expect(vista.estado).toBe('confirmado_conductor');
    expect(vista.angulos.find((a) => a.angulo === 'frontal')!.diferencias).toHaveLength(1);
  });

  it('el administrador lee todo; el conductor ajeno y el cliente ajeno reciben 404', async () => {
    await crear().execute(COND, SERV);
    expect((await obtener().execute(ADM, SERV)).estado).toBe('borrador_manual');
    expect(await code(() => obtener().execute(AJENO, SERV))).toBe('NO_ENCONTRADO');
    expect(await code(() => obtener().execute({ rol: 'cliente', userId: 'otro' }, SERV))).toBe('NO_ENCONTRADO');
  });

  it('leer un reporte «generando» retoma el análisis solo para el conductor y el administrador, no para el cliente', async () => {
    await crear(true, '*').execute(COND, SERV);
    cola.encolados = [];
    await obtener().execute(COND, SERV);
    await obtener().execute(ADM, SERV);
    expect(cola.encolados).toHaveLength(2);
    cola.encolados = [];
    expect(await code(() => obtener().execute(CLI, SERV))).toBe('REPORTE_NO_ENCONTRADO');
    expect(cola.encolados).toEqual([]);
  });
});

describe('ObtenerUrlFotoUseCase', () => {
  let almacen: AlmacenSimulado;
  const url = () => new ObtenerUrlFotoUseCase(repo, almacen);
  beforeEach(async () => {
    almacen = new AlmacenSimulado();
    await crear().execute(COND, SERV);
  });

  it('firma por 180 s solo fotos de los ángulos del reporte y no devuelve la ruta', async () => {
    const r = await url().execute(COND, SERV, 'foto-i-frontal');
    expect(r).toEqual({ url: 'https://storage.invalido.test/ruta/foto-i-frontal.jpg?token=x', expiraEnSegundos: 180 });
    expect(almacen.firmadas).toEqual([['ruta/foto-i-frontal.jpg', 180]]);
    expect(await code(() => url().execute(COND, SERV, 'foto-ajena'))).toBe('REPORTE_NO_ENCONTRADO');
    expect(await code(() => url().execute(COND, SERV, 'foto-f-tablero'))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('el cliente solo desde la confirmación; el ajeno nunca', async () => {
    expect(await code(() => url().execute(CLI, SERV, 'foto-i-frontal'))).toBe('REPORTE_NO_ENCONTRADO');
    const reporte = (await repo.obtenerReporteDeServicio(SERV))!;
    await repo.marcarAngulosSinDiferencias(reporte.id, COND.userId);
    await repo.confirmarReporte(reporte.id, COND.userId);
    expect((await url().execute(CLI, SERV, 'foto-i-frontal')).expiraEnSegundos).toBe(180);
    expect(await code(() => url().execute({ rol: 'cliente', userId: 'otro' }, SERV, 'foto-i-frontal'))).toBe('NO_ENCONTRADO');
    expect(await code(() => url().execute(AJENO, SERV, 'foto-i-frontal'))).toBe('NO_ENCONTRADO');
  });

  it('si Storage falla, 503 genérico sin la ruta', async () => {
    almacen.falla = true;
    const e = await url().execute(COND, SERV, 'foto-i-frontal').catch((x: unknown) => x);
    expect((e as { code: string }).code).toBe('NO_DISPONIBLE');
    expect(JSON.stringify((e as { getResponse(): unknown }).getResponse())).not.toContain('ruta/');
  });
});

describe('auditoría del conductor', () => {
  async function conIa() {
    await crear(true, '*').execute(COND, SERV);
    const reporte = (await repo.obtenerReporteDeServicio(SERV))!;
    await repo.registrarAngulo(reporte.id, 'frontal', [{ tipo: 'rayon', confianza: 0.8, descripcion: 'x' }, { tipo: 'golpe', confianza: 0.3, descripcion: 'y' }], { llamadas: 1, tokens: 1 }, 'h');
    await repo.registrarAngulo(reporte.id, 'capo', [], { llamadas: 1, tokens: 1 }, 'h');
    await repo.terminarAnalisis(reporte.id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null });
    const dif = await repo.listarDiferencias(reporte.id);
    return { reporte, rayon: dif.find((d) => d.tipoIa === 'rayon')!, golpe: dif.find((d) => d.tipoIa === 'golpe')! };
  }

  it('audita: confirma enlazando un preexistente, corrige, descarta y reabre; el comentario se sanea', async () => {
    const { rayon, golpe } = await conIa();
    const auditar = new AuditarDiferenciaUseCase(repo);
    expect(await auditar.execute(COND, SERV, rayon.id, { accion: 'confirmar', hallazgoInicialId: UUID_H.toUpperCase(), comentario: ' es el de <b>antes</b> https://x.test ' })).toMatchObject({ estado: 'confirmada', categoria: 'preexistente' });
    const guardada = (await repo.listarDiferencias(rayon.reporteId)).find((d) => d.id === rayon.id)!;
    expect(guardada.hallazgoInicialId).toBe(UUID_H);
    expect(guardada.comentarioConductor).not.toMatch(/[<>]|http/);
    expect(await auditar.execute(COND, SERV, golpe.id, { accion: 'corregir', tipoFinal: 'alteracion_pintura' })).toMatchObject({ estado: 'corregida', categoria: 'alteracion_pintura' });
    expect(await auditar.execute(COND, SERV, golpe.id, { accion: 'descartar' })).toMatchObject({ estado: 'descartada' });
    expect(await auditar.execute(COND, SERV, golpe.id, { accion: 'reabrir' })).toMatchObject({ estado: 'propuesta' });
  });

  it('valida la entrada antes de tocar nada', async () => {
    const { rayon } = await conIa();
    const auditar = new AuditarDiferenciaUseCase(repo);
    const malas: Array<Record<string, unknown>> = [
      {}, { accion: 'borrar' }, { accion: 5 }, { accion: 'corregir' }, { accion: 'corregir', tipoFinal: 'intacto' }, { accion: 'confirmar', tipoFinal: 'rayon' },
      { accion: 'confirmar', hallazgoInicialId: 'no-uuid' }, { accion: 'confirmar', hallazgoInicialId: 5 }, { accion: 'confirmar', comentario: 5 },
    ];
    for (const m of malas) expect(await code(() => auditar.execute(COND, SERV, rayon.id, m)), JSON.stringify(m)).toBe('DATOS_INVALIDOS');
    expect((await repo.listarDiferencias(rayon.reporteId)).find((d) => d.id === rayon.id)!.estado).toBe('propuesta');
  });

  it('una diferencia de OTRO servicio es como si no existiera', async () => {
    const { rayon } = await conIa();
    repo.sembrar({ id: 's2', angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
    await new CrearReporteUseCase(repo, decision(false, undefined), cola).execute({ rol: 'conductor', userId: 'conductor-de-s2' }, 's2');
    expect(await code(() => new AuditarDiferenciaUseCase(repo).execute({ rol: 'conductor', userId: 'conductor-de-s2' }, 's2', rayon.id, { accion: 'descartar' }))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('acceso y estado: ajeno 404, cliente/administrador 403, generando 409, servicio fuera de camino de regreso 409', async () => {
    const { rayon } = await conIa();
    const auditar = new AuditarDiferenciaUseCase(repo);
    expect(await code(() => auditar.execute(AJENO, SERV, rayon.id, { accion: 'descartar' }))).toBe('NO_ENCONTRADO');
    expect(await code(() => auditar.execute(CLI, SERV, rayon.id, { accion: 'descartar' }))).toBe('PROHIBIDO');
    expect(await code(() => auditar.execute(ADM, SERV, rayon.id, { accion: 'descartar' }))).toBe('PROHIBIDO');
    repo.moverServicio(SERV, 'vehiculo_entregado');
    expect(await code(() => auditar.execute(COND, SERV, rayon.id, { accion: 'descartar' }))).toBe('ESTADO_SERVICIO_INVALIDO');
  });

  it('un reporte que se está generando no se audita', async () => {
    await crear(true, '*').execute(COND, SERV);
    expect(await code(() => new MarcarSinDiferenciasUseCase(repo).execute(COND, SERV))).toBe('REPORTE_GENERANDO');
    expect(await code(() => new ConfirmarReporteUseCase(repo).execute(COND, SERV))).toBe('REPORTE_GENERANDO');
  });

  it('agrega a mano (validando ángulo, tipo y enlace) y marca ángulos', async () => {
    await crear().execute(COND, SERV);
    const agregar = new AgregarDiferenciaUseCase(repo);
    expect(await agregar.execute(COND, SERV, { angulo: 'capo', tipo: 'abolladura', comentario: 'nuevo' })).toMatchObject({ categoria: 'dano_nuevo' });
    for (const mala of [{}, { angulo: 'Capo!', tipo: 'rayon' }, { angulo: 'capo', tipo: 'intacto' }, { angulo: 'capo', tipo: 'rayon', hallazgoInicialId: 'x' }]) {
      expect(await code(() => agregar.execute(COND, SERV, mala))).toBe('DATOS_INVALIDOS');
    }
    expect(await code(() => agregar.execute(COND, SERV, { angulo: 'tablero', tipo: 'rayon' }))).toBe('ANGULO_NO_CORRESPONDE');
    const marcar = new MarcarAnguloUseCase(repo);
    expect(await marcar.execute(COND, SERV, 'frontal', 'igual')).toEqual({ marca: 'igual', repetida: false });
    expect(await code(() => marcar.execute(COND, SERV, 'frontal', 'con_diferencias'))).toBe('DATOS_INVALIDOS');
    expect(await code(() => marcar.execute(COND, SERV, '../x', 'igual'))).toBe('DATOS_INVALIDOS');
  });

  it('confirma solo con todo auditado (lista qué falta), es idempotente y después ya no admite cambios', async () => {
    const { reporte, rayon, golpe } = await conIa();
    const confirmar = new ConfirmarReporteUseCase(repo);
    const e = await confirmar.execute(COND, SERV).catch((x: unknown) => x as { code: string; getResponse(): Record<string, unknown> });
    expect((e as { code: string }).code).toBe('QUEDAN_SIN_AUDITAR');
    expect((e as { getResponse(): unknown }).getResponse()).toMatchObject({ propuestas: 2 });
    const auditar = new AuditarDiferenciaUseCase(repo);
    await auditar.execute(COND, SERV, rayon.id, { accion: 'confirmar' });
    await auditar.execute(COND, SERV, golpe.id, { accion: 'descartar' });
    expect(await new MarcarSinDiferenciasUseCase(repo).execute(COND, SERV)).toEqual({ marcados: 1 });
    expect(await confirmar.execute(COND, SERV)).toMatchObject({ repetida: false, porcentaje: 50 });
    repo.moverServicio(SERV, 'vehiculo_entregado');
    expect(await confirmar.execute(COND, SERV)).toMatchObject({ repetida: true });
    expect(await code(() => auditar.execute(COND, SERV, rayon.id, { accion: 'reabrir' }))).toBe('ESTADO_SERVICIO_INVALIDO');
    void reporte;
  });

  it('el modo manual completo', async () => {
    await crear().execute(COND, SERV);
    await new AgregarDiferenciaUseCase(repo).execute(COND, SERV, { angulo: 'frontal', tipo: 'rayon' });
    await new MarcarAnguloUseCase(repo).execute(COND, SERV, 'capo', 'igual');
    expect(await new ConfirmarReporteUseCase(repo).execute(COND, SERV)).toMatchObject({ porcentaje: 50, comparables: 2, conCambios: 1 });
    expect((await repo.obtenerReporteDeServicio(SERV))!.generadoPor).toBe('manual');
  });

  it('el catálogo de ángulos que se pide a la base es el de la plantilla', async () => {
    const espiar = vi.spyOn(repo, 'crearReporte');
    await crear().execute(COND, SERV);
    expect(espiar).toHaveBeenCalledWith(SERV, ANGULOS_COMPARATIVO, false);
  });
});
