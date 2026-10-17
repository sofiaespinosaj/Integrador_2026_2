import { ANGULOS_OBLIGATORIOS, VERSION_PLANTILLA } from '../domain/plantilla-angulos.js';
import { AlmacenFotosMemoria, entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { CerrarInspeccionUseCase } from './cerrar-inspeccion.use-case.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { ObtenerUrlFotoUseCase } from './obtener-url-foto.use-case.js';

// HU13 · T26 · RF-25, RF-26, RF-35, RF-56. Cerrar la inspección (solo con los obligatorios CONFIRMADOS) y emitir la URL firmada de
// 180 s de una foto (conductor asignado o administrador).
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const clave = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

async function escenario(confirmar: readonly string[] = ANGULOS_OBLIGATORIOS) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
  repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
  const insp = await repo.abrirInspeccion('s1');
  const otraInsp = await repo.abrirInspeccion('s2');
  let n = 0;
  const tomas = new Map<string, string>();
  for (const angulo of confirmar) {
    const t = (await repo.registrarToma(entradaToma(insp.id, angulo, clave(++n)))).toma;
    await repo.confirmarToma(t.id, 'u-cond', false);
    tomas.set(angulo, t.id);
  }
  const almacen = new AlmacenFotosMemoria();
  return { repo, insp, otraInsp, tomas, almacen, cerrar: new CerrarInspeccionUseCase(repo), url: new ObtenerUrlFotoUseCase(repo, almacen), siguiente: () => clave(++n + 100) };
}
const fallo = async (p: Promise<unknown>): Promise<ErrorInspeccion> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error');
};
const body = (e: ErrorInspeccion) => e.getResponse() as { code: string; faltan?: string[]; message: string };

describe('CerrarInspeccionUseCase', () => {
  it('con los 10 obligatorios confirmados cierra, guarda la versión de la plantilla y quién cierra sale del token', async () => {
    const { cerrar, repo, insp } = await escenario();
    const original = repo.cerrarInspeccion.bind(repo);
    let recibido: unknown[] = [];
    repo.cerrarInspeccion = async (...args) => {
      recibido = args;
      return original(...args);
    };
    expect(await cerrar.execute(CONDUCTOR, 's1')).toEqual({ cerrada: true, repetida: false });
    expect(recibido).toEqual([insp.id, 'u-cond', ANGULOS_OBLIGATORIOS, VERSION_PLANTILLA]);
    const guardada = await repo.obtenerInspeccion('s1');
    expect([guardada?.estado, guardada?.versionPlantilla]).toEqual(['cerrada', VERSION_PLANTILLA]);
  });

  it('las tomas subidas sin confirmar (opcionales pendientes) quedan descartadas al cerrar', async () => {
    const { cerrar, repo, insp } = await escenario();
    const pendiente = (await repo.registrarToma(entradaToma(insp.id, 'baul', clave(77)))).toma;
    await cerrar.execute(CONDUCTOR, 's1');
    expect((await repo.obtenerToma(pendiente.id))?.estado).toBe('descartada');
  });

  it('faltan obligatorios → 409 FALTAN_OBLIGATORIOS con la lista en el orden de la plantilla, SIN llamar a la función de cierre', async () => {
    const confirmados = ANGULOS_OBLIGATORIOS.filter((a) => a !== 'tablero' && a !== 'trasera');
    const { cerrar, repo } = await escenario(confirmados);
    const e = await fallo(cerrar.execute(CONDUCTOR, 's1'));
    expect(e.getStatus()).toBe(409);
    expect(body(e)).toMatchObject({ code: 'FALTAN_OBLIGATORIOS', message: 'Faltan fotos obligatorias', faltan: ['trasera', 'tablero'] });
    expect(repo.llamadas).not.toContain('cerrarInspeccion');
  });

  it('una toma solo SUBIDA (sin confirmar) no cuenta como obligatorio hecho', async () => {
    const { cerrar, repo, insp, tomas } = await escenario();
    // La del frente se reemplaza por otra sin confirmar.
    await repo.registrarToma(entradaToma(insp.id, 'frontal', clave(88)));
    expect(tomas.has('frontal')).toBe(true);
    expect(body(await fallo(cerrar.execute(CONDUCTOR, 's1'))).faltan).toEqual(['frontal']);
  });

  it('sin inspección abierta → 409 FALTAN_OBLIGATORIOS con todos los obligatorios', async () => {
    const repo = new InspeccionesRepositorioMemoria();
    repo.agregarServicio({ id: 's9', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
    const e = await fallo(new CerrarInspeccionUseCase(repo).execute(CONDUCTOR, 's9'));
    expect(body(e).faltan).toEqual([...ANGULOS_OBLIGATORIOS]);
  });

  it('es idempotente: cerrar otra vez responde 200 «repetida», incluso si el servicio ya avanzó', async () => {
    const { cerrar, repo } = await escenario();
    await cerrar.execute(CONDUCTOR, 's1');
    repo.cambiarEstadoServicio('s1', 'en_camino_lavadero');
    expect(await cerrar.execute(CONDUCTOR, 's1')).toEqual({ cerrada: true, repetida: true });
  });

  it('con el servicio en otro estado y la inspección en curso → 409 ESTADO_SERVICIO_INVALIDO', async () => {
    const { cerrar, repo } = await escenario();
    repo.cambiarEstadoServicio('s1', 'cancelado');
    expect(body(await fallo(cerrar.execute(CONDUCTOR, 's1'))).code).toBe('ESTADO_SERVICIO_INVALIDO');
  });

  it('si en la carrera la base dice que faltan (alguien reemplazó una toma), responde 409 con lo que faltó', async () => {
    const { cerrar, repo } = await escenario();
    repo.cerrarInspeccion = async () => ({ cerrada: false, faltan: ['trasera'], repetida: false });
    const e = await fallo(cerrar.execute(CONDUCTOR, 's1'));
    expect(body(e)).toMatchObject({ code: 'FALTAN_OBLIGATORIOS', faltan: ['trasera'] });
  });

  it('otro conductor → 404 sin tocar la base; cliente y administrador → 403', async () => {
    const { cerrar, repo } = await escenario();
    expect((await fallo(cerrar.execute(OTRO, 's1'))).getStatus()).toBe(404);
    expect((await fallo(cerrar.execute({ rol: 'cliente', userId: 'c' }, 's1'))).getStatus()).toBe(403);
    expect((await fallo(cerrar.execute(ADMIN, 's1'))).getStatus()).toBe(403);
    expect(repo.llamadas).not.toContain('cerrarInspeccion');
  });

  it('un servicio inexistente → el mismo 404 que uno ajeno', async () => {
    const { cerrar } = await escenario();
    const ajeno = await fallo(cerrar.execute(OTRO, 's1'));
    const inexistente = await fallo(cerrar.execute(CONDUCTOR, 'no-existe'));
    expect(ajeno.getResponse()).toEqual(inexistente.getResponse());
  });
});

describe('ObtenerUrlFotoUseCase', () => {
  it('el conductor asignado recibe una URL firmada de 180 segundos', async () => {
    const { url, tomas, almacen, repo } = await escenario();
    const r = await url.execute(CONDUCTOR, 's1', tomas.get('frontal')!);
    expect(r.expiraEnSegundos).toBe(180);
    expect(r.url).toContain('180');
    const toma = await repo.obtenerToma(tomas.get('frontal')!);
    expect(almacen.firmadas).toEqual([{ ruta: toma!.ruta, segundos: 180 }]);
  });

  it('el administrador también puede (solo lectura)', async () => {
    const { url, tomas } = await escenario();
    expect((await url.execute(ADMIN, 's1', tomas.get('frontal')!)).expiraEnSegundos).toBe(180);
  });

  it('la respuesta solo trae la URL y la vigencia: nada más', async () => {
    const { url, tomas } = await escenario();
    expect(Object.keys(await url.execute(CONDUCTOR, 's1', tomas.get('frontal')!)).sort()).toEqual(['expiraEnSegundos', 'url']);
  });

  it('también firma una toma reemplazada o descartada (el historial se conserva y el admin puede verlo)', async () => {
    const { url, tomas, repo, insp } = await escenario();
    await repo.registrarToma(entradaToma(insp.id, 'frontal', clave(55))); // reemplaza la confirmada
    expect((await repo.obtenerToma(tomas.get('frontal')!))?.estado).toBe('reemplazada');
    expect((await url.execute(ADMIN, 's1', tomas.get('frontal')!)).expiraEnSegundos).toBe(180);
  });

  it('una foto de otro servicio (mismo conductor) o inexistente → el MISMO 404, y no se firma nada', async () => {
    const { url, repo, otraInsp, almacen } = await escenario();
    const deOtro = (await repo.registrarToma(entradaToma(otraInsp.id, 'frontal', clave(66)))).toma;
    const ajena = await fallo(url.execute(CONDUCTOR, 's1', deOtro.id));
    const inexistente = await fallo(url.execute(CONDUCTOR, 's1', 'no-existe'));
    expect(ajena.getStatus()).toBe(404);
    expect(ajena.getResponse()).toEqual(inexistente.getResponse());
    expect(almacen.firmadas).toEqual([]);
  });

  it('otro conductor → 404; cliente → 403; no se firma nada', async () => {
    const { url, tomas, almacen } = await escenario();
    expect((await fallo(url.execute(OTRO, 's1', tomas.get('frontal')!))).getStatus()).toBe(404);
    expect((await fallo(url.execute({ rol: 'cliente', userId: 'c' }, 's1', tomas.get('frontal')!))).getStatus()).toBe(403);
    expect(almacen.firmadas).toEqual([]);
  });

  it('si Storage falla → 503 ALMACENAMIENTO_NO_DISPONIBLE, aunque lance un error crudo con la ruta', async () => {
    const { url, tomas, almacen } = await escenario();
    almacen.fallos.firmar = true;
    expect(body(await fallo(url.execute(CONDUCTOR, 's1', tomas.get('frontal')!))).code).toBe('ALMACENAMIENTO_NO_DISPONIBLE');

    almacen.fallos.firmar = false;
    almacen.firmar = async () => {
      throw new Error('StorageApiError: object insp-1/obj-9.jpg not found');
    };
    const e = await fallo(url.execute(CONDUCTOR, 's1', tomas.get('frontal')!));
    expect(e.getStatus()).toBe(503);
    expect(JSON.stringify(e.getResponse())).not.toMatch(/insp-|obj-|jpg|Storage/);
  });
});
