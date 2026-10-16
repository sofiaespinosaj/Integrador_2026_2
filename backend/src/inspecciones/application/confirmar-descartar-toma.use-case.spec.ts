import { entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { ConfirmarTomaUseCase } from './confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from './descartar-toma.use-case.js';
import { ErrorInspeccion } from './errores-inspeccion.js';

// HU13 · T25 · RF-21…RF-24, RF-56. Confirmar («se ve clara») y descartar una toma. La foto debe pertenecer a la inspección del
// servicio de la URL: si es de otro servicio (aunque el conductor sea el mismo) o no existe → el MISMO 404.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const CLAVE = (n: number) => `${n}0000000-0000-4000-8000-000000000000`;

async function escenario() {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
  repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' }); // mismo conductor, otro servicio
  const i1 = await repo.abrirInspeccion('s1');
  const i2 = await repo.abrirInspeccion('s2');
  const limpia = (await repo.registrarToma(entradaToma(i1.id, 'frontal', CLAVE(1)))).toma;
  const conAviso = (
    await repo.registrarToma({ ...entradaToma(i1.id, 'trasera', CLAVE(2)), aceptable: false, problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }] })
  ).toma;
  const deOtroServicio = (await repo.registrarToma(entradaToma(i2.id, 'frontal', CLAVE(3)))).toma;
  return { repo, limpia, conAviso, deOtroServicio, confirmar: new ConfirmarTomaUseCase(repo), descartar: new DescartarTomaUseCase(repo) };
}
const fallo = async (p: Promise<unknown>): Promise<ErrorInspeccion> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error');
};
const code = (e: ErrorInspeccion) => (e.getResponse() as { code: string }).code;

describe('ConfirmarTomaUseCase', () => {
  it('confirma una toma aceptable sin pedir aceptación y responde con la vista de la toma (sin ruta)', async () => {
    const { confirmar, limpia } = await escenario();
    const r = await confirmar.execute(CONDUCTOR, 's1', limpia.id, false);
    expect(r.foto).toMatchObject({ id: limpia.id, estado: 'confirmada', conAdvertencias: false, repetida: false });
    expect(JSON.stringify(r)).not.toMatch(/insp-|ruta|claveToma|\.jpg/);
  });

  it('registra al conductor del TOKEN como quien confirma', async () => {
    const { confirmar, limpia, repo } = await escenario();
    const original = repo.confirmarToma.bind(repo);
    let quien = '';
    repo.confirmarToma = async (id, userId, conAdvertencias) => {
      quien = userId;
      return original(id, userId, conAdvertencias);
    };
    await confirmar.execute(CONDUCTOR, 's1', limpia.id, false);
    expect(quien).toBe('u-cond');
  });

  it('una toma con advertencias exige la aceptación explícita; sin ella → 409 y la toma sigue sin confirmar', async () => {
    const { confirmar, conAviso, repo } = await escenario();
    const e = await fallo(confirmar.execute(CONDUCTOR, 's1', conAviso.id, false));
    expect([e.getStatus(), code(e)]).toEqual([409, 'REQUIERE_ACEPTAR_ADVERTENCIAS']);
    expect((await repo.obtenerToma(conAviso.id))?.estado).toBe('subida');
  });

  it('con la aceptación explícita se confirma y queda registrada como «con advertencias»', async () => {
    const { confirmar, conAviso, repo } = await escenario();
    const r = await confirmar.execute(CONDUCTOR, 's1', conAviso.id, true);
    expect(r.foto).toMatchObject({ estado: 'confirmada', conAdvertencias: true });
    expect((await repo.obtenerToma(conAviso.id))?.conAdvertencias).toBe(true);
  });

  it('aceptar sin que haya advertencias no marca la toma «con advertencias»', async () => {
    const { confirmar, limpia } = await escenario();
    expect((await confirmar.execute(CONDUCTOR, 's1', limpia.id, true)).foto.conAdvertencias).toBe(false);
  });

  it('confirmar una toma ya confirmada es idempotente: 200, sin tocar la base otra vez', async () => {
    const { confirmar, limpia, repo } = await escenario();
    await confirmar.execute(CONDUCTOR, 's1', limpia.id, false);
    const segunda = await confirmar.execute(CONDUCTOR, 's1', limpia.id, false);
    expect(segunda.foto.estado).toBe('confirmada');
    expect(repo.llamadas.filter((l) => l === 'confirmarToma')).toHaveLength(1);
  });

  it('la idempotencia no depende de la aceptación: reconfirmar una con advertencias sin aceptar también responde 200', async () => {
    const { confirmar, conAviso } = await escenario();
    await confirmar.execute(CONDUCTOR, 's1', conAviso.id, true);
    expect((await confirmar.execute(CONDUCTOR, 's1', conAviso.id, false)).foto.conAdvertencias).toBe(true);
  });

  it('una foto de OTRO servicio (aunque sea del mismo conductor) → el mismo 404 que una inexistente', async () => {
    const { confirmar, deOtroServicio, repo } = await escenario();
    const ajena = await fallo(confirmar.execute(CONDUCTOR, 's1', deOtroServicio.id, false));
    const inexistente = await fallo(confirmar.execute(CONDUCTOR, 's1', 'no-existe', false));
    expect(ajena.getStatus()).toBe(404);
    expect(ajena.getResponse()).toEqual(inexistente.getResponse());
    expect((await repo.obtenerToma(deOtroServicio.id))?.estado).toBe('subida'); // no se tocó
  });

  it('un servicio sin inspección abierta → 404', async () => {
    const { confirmar, repo } = await escenario();
    repo.agregarServicio({ id: 's3', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
    expect((await fallo(confirmar.execute(CONDUCTOR, 's3', 'x', false))).getStatus()).toBe(404);
  });

  it.each(['reemplazada', 'descartada'] as const)('una toma %s → 409 FOTO_NO_VIGENTE', async (estado) => {
    const { confirmar, repo, limpia } = await escenario();
    if (estado === 'descartada') await repo.descartarToma(limpia.id);
    else await repo.registrarToma(entradaToma(limpia.inspeccionId, 'frontal', CLAVE(9)));
    const e = await fallo(confirmar.execute(CONDUCTOR, 's1', limpia.id, true));
    expect([e.getStatus(), code(e)]).toEqual([409, 'FOTO_NO_VIGENTE']);
  });

  it('si el servicio ya no está en inspeccion_inicial → 409 ESTADO_SERVICIO_INVALIDO', async () => {
    const { confirmar, limpia, repo } = await escenario();
    repo.cambiarEstadoServicio('s1', 'en_camino_lavadero');
    expect(code(await fallo(confirmar.execute(CONDUCTOR, 's1', limpia.id, false)))).toBe('ESTADO_SERVICIO_INVALIDO');
  });

  it('otro conductor → 404; cliente y administrador → 403', async () => {
    const { confirmar, limpia } = await escenario();
    expect((await fallo(confirmar.execute(OTRO, 's1', limpia.id, false))).getStatus()).toBe(404);
    expect((await fallo(confirmar.execute({ rol: 'cliente', userId: 'c' }, 's1', limpia.id, false))).getStatus()).toBe(403);
    expect((await fallo(confirmar.execute({ rol: 'admin', userId: 'a' }, 's1', limpia.id, false))).getStatus()).toBe(403);
  });
});

describe('DescartarTomaUseCase', () => {
  it('descarta una toma no confirmada', async () => {
    const { descartar, limpia, repo } = await escenario();
    const r = await descartar.execute(CONDUCTOR, 's1', limpia.id);
    expect(r.foto.estado).toBe('descartada');
    expect((await repo.obtenerToma(limpia.id))?.estado).toBe('descartada');
  });

  it('una toma confirmada no se descarta: 409 FOTO_YA_CONFIRMADA (para cambiarla se toma otra)', async () => {
    const { descartar, confirmar, limpia } = await escenario();
    await confirmar.execute(CONDUCTOR, 's1', limpia.id, false);
    const e = await fallo(descartar.execute(CONDUCTOR, 's1', limpia.id));
    expect([e.getStatus(), code(e)]).toEqual([409, 'FOTO_YA_CONFIRMADA']);
  });

  it('descartar dos veces → 409 FOTO_NO_VIGENTE la segunda', async () => {
    const { descartar, limpia } = await escenario();
    await descartar.execute(CONDUCTOR, 's1', limpia.id);
    expect(code(await fallo(descartar.execute(CONDUCTOR, 's1', limpia.id)))).toBe('FOTO_NO_VIGENTE');
  });

  it('una foto de otro servicio o inexistente → el mismo 404', async () => {
    const { descartar, deOtroServicio } = await escenario();
    const ajena = await fallo(descartar.execute(CONDUCTOR, 's1', deOtroServicio.id));
    const inexistente = await fallo(descartar.execute(CONDUCTOR, 's1', 'no-existe'));
    expect(ajena.getStatus()).toBe(404);
    expect(ajena.getResponse()).toEqual(inexistente.getResponse());
  });

  it('si el servicio ya no está en inspeccion_inicial → 409', async () => {
    const { descartar, limpia, repo } = await escenario();
    repo.cambiarEstadoServicio('s1', 'cancelado');
    expect(code(await fallo(descartar.execute(CONDUCTOR, 's1', limpia.id)))).toBe('ESTADO_SERVICIO_INVALIDO');
  });

  it('otro conductor → 404; cliente y administrador → 403', async () => {
    const { descartar, limpia } = await escenario();
    expect((await fallo(descartar.execute(OTRO, 's1', limpia.id))).getStatus()).toBe(404);
    expect((await fallo(descartar.execute({ rol: 'cliente', userId: 'c' }, 's1', limpia.id))).getStatus()).toBe(403);
    expect((await fallo(descartar.execute({ rol: 'admin', userId: 'a' }, 's1', limpia.id))).getStatus()).toBe(403);
  });
});
