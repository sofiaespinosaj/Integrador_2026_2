import { LIMITES_EXCEPCIONES } from '../domain/excepciones.js';
import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS } from '../domain/plantilla-angulos.js';
import { entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import type { ErrorInspeccion } from './errores-inspeccion.js';
import { RegistrarExcepcionUseCase } from './registrar-excepcion.use-case.js';
import { RetirarExcepcionUseCase } from './retirar-excepcion.use-case.js';

// HU18 · T20 · RH18-40 a 44, RH18-47 a 49, CA-8, CA-9, CA-30, CA-33, CA-34. Registrar y retirar excepciones de la inspección FINAL.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLIENTE = { rol: 'cliente', userId: 'u-cli' };
const OBLIG = [...ANGULOS_OBLIGATORIOS];
const OPCIONAL = PLANTILLA_ANGULOS.find((a) => !a.obligatorio)!.id;
const MAX = LIMITES_EXCEPCIONES.maxActivas;
let n = 0;
const clave = () => `${++n}0000000-0000-4000-8000-000000000000`;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as ErrorInspeccion).code;
  }
  return null;
};

async function escenario(opciones: { estado?: string; abrir?: boolean; conInicial?: boolean } = {}) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: opciones.estado ?? 'en_camino_regreso', conductorUserId: 'u-cond' });
  if (opciones.conInicial) {
    const ini = await repo.abrirInspeccion('s1');
    for (const a of [...OBLIG, OPCIONAL]) await repo.confirmarToma((await repo.registrarToma(entradaToma(ini.id, a, clave()))).toma.id, 'u', false);
    await repo.cerrarInspeccion(ini.id, 'u', OBLIG, 1);
  }
  const fin = opciones.abrir === false ? null : await repo.abrirInspeccion('s1', 'final');
  const tomar = async (angulo: string) => repo.confirmarToma((await repo.registrarToma(entradaToma(fin!.id, angulo, clave()))).toma.id, 'u', false);
  return { repo, fin, tomar, registrar: new RegistrarExcepcionUseCase(repo), retirar: new RetirarExcepcionUseCase(repo) };
}

describe('RegistrarExcepcionUseCase', () => {
  it('registra y responde con la excepción (sin quién la creó); repetirla es idempotente', async () => {
    const { registrar } = await escenario();
    const a = await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[9], motivo: 'falla_del_dispositivo' });
    expect(a.nueva).toBe(true);
    expect(a.excepcion).toMatchObject({ angulo: OBLIG[9], motivo: 'falla_del_dispositivo', estado: 'activa' });
    expect(JSON.stringify(a)).not.toMatch(/u-cond|actor|creada/);
    const b = await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[9], motivo: 'falla_del_dispositivo' });
    expect(b.nueva).toBe(false);
    expect(b.excepcion.id).toBe(a.excepcion.id);
  });

  it('ángulo que no es de la plantilla → ANGULO_NO_VALIDO; motivo fuera de la lista → MOTIVO_NO_VALIDO; ninguno llega a la base', async () => {
    const { registrar, repo } = await escenario();
    expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: 'no_existe', motivo: 'acceso_bloqueado' }))).toBe('ANGULO_NO_VALIDO');
    for (const angulo of ['', undefined, 7, '__proto__', 'toString']) {
      expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: angulo as never, motivo: 'acceso_bloqueado' }))).toBe('ANGULO_NO_VALIDO');
    }
    for (const motivo of ['otro', 'elemento_inexistente', '', undefined, null, 5, 'texto libre largo']) {
      expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: motivo as never }))).toBe('MOTIVO_NO_VALIDO');
    }
    expect(repo.llamadas).not.toContain('registrarExcepcion');
  });

  it('ángulo opcional SIN foto inicial → EXCEPCION_NO_PERMITIDA; CON foto inicial sí (la decide la base)', async () => {
    const sin = await escenario();
    expect(await code(sin.registrar.execute(CONDUCTOR, 's1', { angulo: OPCIONAL, motivo: 'acceso_bloqueado' }))).toBe('EXCEPCION_NO_PERMITIDA');
    const con = await escenario({ conInicial: true });
    expect((await con.registrar.execute(CONDUCTOR, 's1', { angulo: OPCIONAL, motivo: 'acceso_bloqueado' })).nueva).toBe(true);
  });

  it('ángulo con toma confirmada → EXCEPCION_NO_PERMITIDA', async () => {
    const { registrar, tomar } = await escenario();
    await tomar(OBLIG[0]);
    expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' }))).toBe('EXCEPCION_NO_PERMITIDA');
  });

  it('otra excepción activa distinta en el ángulo → EXCEPCION_YA_REGISTRADA', async () => {
    const { registrar } = await escenario();
    await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' });
    expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'espacio_insuficiente' }))).toBe('EXCEPCION_YA_REGISTRADA');
  });

  it('TOPE: la respuesta temprana corta antes de llamar a la base y trae el máximo', async () => {
    const { registrar, repo } = await escenario();
    for (const a of OBLIG.slice(0, MAX)) await registrar.execute(CONDUCTOR, 's1', { angulo: a, motivo: 'acceso_bloqueado' });
    const llamadas = repo.llamadas.filter((l) => l === 'registrarExcepcion').length;
    const e = await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[MAX], motivo: 'acceso_bloqueado' }).catch((x) => x);
    expect(e.code).toBe('TOPE_EXCEPCIONES');
    expect(e.getResponse()).toMatchObject({ max: MAX });
    expect(repo.llamadas.filter((l) => l === 'registrarExcepcion').length).toBe(llamadas); // no llegó a la base
  });

  it('repetir una excepción ya registrada con el tope lleno NO falla (idempotente)', async () => {
    const { registrar } = await escenario();
    for (const a of OBLIG.slice(0, MAX)) await registrar.execute(CONDUCTOR, 's1', { angulo: a, motivo: 'acceso_bloqueado' });
    const r = await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' });
    expect(r.nueva).toBe(false);
  });

  it('CONTEO EFECTIVO: excepción → toma confirmada en ese ángulo → se puede registrar otra sin superar el tope (CA-30)', async () => {
    const { registrar, tomar } = await escenario();
    for (const a of OBLIG.slice(0, MAX)) await registrar.execute(CONDUCTOR, 's1', { angulo: a, motivo: 'acceso_bloqueado' });
    expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[MAX], motivo: 'acceso_bloqueado' }))).toBe('TOPE_EXCEPCIONES');
    await tomar(OBLIG[0]);
    expect((await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[MAX], motivo: 'acceso_bloqueado' })).nueva).toBe(true);
  });

  it('estado del servicio distinto de en_camino_regreso → ESTADO_SERVICIO_INVALIDO_FINAL; final sin abrir → 404', async () => {
    const mal = await escenario({ estado: 'lavado_terminado' });
    expect(await code(mal.registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' }))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    const sin = await escenario({ abrir: false });
    expect(await code(sin.registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' }))).toBe('NO_ENCONTRADO');
  });

  it('con la final cerrada → INSPECCION_CERRADA', async () => {
    const { registrar, tomar, repo, fin } = await escenario();
    for (const a of OBLIG) await tomar(a);
    await repo.cerrarInspeccionFinal({ inspeccionId: fin!.id, actorUserId: 'u', obligatorios: OBLIG, opcionales: [], version: 1, maxActivas: MAX });
    expect(await code(registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' }))).toBe('INSPECCION_CERRADA');
  });

  it('acceso: ajeno o inexistente → 404; cliente y admin → 403', async () => {
    const { registrar } = await escenario();
    const dto = { angulo: OBLIG[0], motivo: 'acceso_bloqueado' };
    expect(await code(registrar.execute(OTRO, 's1', dto))).toBe('NO_ENCONTRADO');
    expect(await code(registrar.execute(CONDUCTOR, 'no-existe', dto))).toBe('NO_ENCONTRADO');
    expect(await code(registrar.execute(CLIENTE, 's1', dto))).toBe('PROHIBIDO');
    expect(await code(registrar.execute(ADMIN, 's1', dto))).toBe('PROHIBIDO');
  });
});

describe('RetirarExcepcionUseCase', () => {
  it('retira sin borrar, es idempotente y deja registrar otra en el ángulo (CA-33)', async () => {
    const { registrar, retirar, repo, fin } = await escenario();
    const e = (await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' })).excepcion;
    expect(await retirar.execute(CONDUCTOR, 's1', e.id)).toEqual({ retirada: true, repetida: false });
    expect(await retirar.execute(CONDUCTOR, 's1', e.id)).toEqual({ retirada: true, repetida: true });
    expect((await repo.listarExcepciones(fin!.id)).length).toBe(1); // no se borró
    expect((await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'espacio_insuficiente' })).nueva).toBe(true);
  });

  it('excepción inexistente o de otro servicio → 404; final sin abrir → 404; cerrada → INSPECCION_CERRADA', async () => {
    const { registrar, retirar, repo, tomar, fin } = await escenario();
    expect(await code(retirar.execute(CONDUCTOR, 's1', 'no-existe'))).toBe('NO_ENCONTRADO');
    repo.agregarServicio({ id: 's2', estado: 'en_camino_regreso', conductorUserId: 'u-cond' });
    const otra = await repo.abrirInspeccion('s2', 'final');
    const eOtra = (
      await repo.registrarExcepcion({ inspeccionId: otra.id, angulo: OBLIG[0], motivo: 'acceso_bloqueado', actorUserId: 'u', obligatorios: OBLIG, opcionales: [], maxActivas: MAX })
    ).excepcion;
    expect(await code(retirar.execute(CONDUCTOR, 's1', eOtra.id))).toBe('NO_ENCONTRADO');
    const sin = await escenario({ abrir: false });
    expect(await code(sin.retirar.execute(CONDUCTOR, 's1', 'x'))).toBe('NO_ENCONTRADO');

    const e = (await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' })).excepcion;
    for (const a of OBLIG.slice(1)) await tomar(a);
    await repo.cerrarInspeccionFinal({ inspeccionId: fin!.id, actorUserId: 'u', obligatorios: OBLIG, opcionales: [], version: 1, maxActivas: MAX });
    expect(await code(retirar.execute(CONDUCTOR, 's1', e.id))).toBe('INSPECCION_CERRADA');
  });

  it('con el servicio fuera de en_camino_regreso y la final en curso → ESTADO_SERVICIO_INVALIDO_FINAL', async () => {
    const { registrar, retirar, repo } = await escenario();
    const e = (await registrar.execute(CONDUCTOR, 's1', { angulo: OBLIG[0], motivo: 'acceso_bloqueado' })).excepcion;
    repo.cambiarEstadoServicio('s1', 'lavado_terminado');
    expect(await code(retirar.execute(CONDUCTOR, 's1', e.id))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
  });

  it('acceso: ajeno → 404; cliente y admin → 403', async () => {
    const { retirar } = await escenario();
    expect(await code(retirar.execute(OTRO, 's1', 'x'))).toBe('NO_ENCONTRADO');
    expect(await code(retirar.execute(CLIENTE, 's1', 'x'))).toBe('PROHIBIDO');
    expect(await code(retirar.execute(ADMIN, 's1', 'x'))).toBe('PROHIBIDO');
  });
});
