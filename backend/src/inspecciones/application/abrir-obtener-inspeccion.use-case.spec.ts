import { ANGULOS_OBLIGATORIOS } from '../domain/plantilla-angulos.js';
import { entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { AbrirInspeccionUseCase } from './abrir-inspeccion.use-case.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { ObtenerInspeccionUseCase } from './obtener-inspeccion.use-case.js';

// HU13 · T22 · RF-06, RF-07, RF-32. Abrir/retomar y leer la inspección. Acceso: conductor asignado (lee y escribe), admin (solo
// lee), cualquier otro rol 403; conductor ajeno o servicio inexistente → 404 con el MISMO cuerpo.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLIENTE = { rol: 'cliente', userId: 'u-cli' };

function escenario(estadoServicio = 'inspeccion_inicial') {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: estadoServicio, conductorUserId: 'u-cond' });
  return { repo, abrir: new AbrirInspeccionUseCase(repo), obtener: new ObtenerInspeccionUseCase(repo) };
}
const error = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return e as ErrorInspeccion;
  }
};

describe('ObtenerInspeccionUseCase', () => {
  it('el conductor asignado ve la plantilla sin abrir nada (iniciada = false)', async () => {
    const { obtener, repo } = escenario();
    const v = await obtener.execute(CONDUCTOR, 's1');
    expect(v.iniciada).toBe(false);
    expect(v.angulos).toHaveLength(13);
    expect(repo.llamadas).not.toContain('abrirInspeccion'); // leer no crea nada
  });

  it('se puede leer en cualquier estado del servicio (solo lectura)', async () => {
    const { obtener } = escenario('en_camino_lavadero');
    expect((await obtener.execute(CONDUCTOR, 's1')).servicioId).toBe('s1');
  });

  it('el administrador lee la de cualquier servicio', async () => {
    const { obtener } = escenario();
    expect((await obtener.execute(ADMIN, 's1')).servicioId).toBe('s1');
  });

  it('otro conductor y un servicio inexistente → 404 con el MISMO cuerpo', async () => {
    const { obtener } = escenario();
    const ajeno = await error(obtener.execute(OTRO, 's1'));
    const inexistente = await error(obtener.execute(CONDUCTOR, 'no-existe'));
    expect(ajeno?.getStatus()).toBe(404);
    expect(inexistente?.getStatus()).toBe(404);
    expect(ajeno?.getResponse()).toEqual(inexistente?.getResponse());
  });

  it('el cliente (dueño o no) → 403', async () => {
    const { obtener } = escenario();
    const e = await error(obtener.execute(CLIENTE, 's1'));
    expect(e?.getStatus()).toBe(403);
  });

  it('el administrador sobre un servicio inexistente → 404', async () => {
    const { obtener } = escenario();
    expect((await error(obtener.execute(ADMIN, 'no-existe')))?.getStatus()).toBe(404);
  });

  it('refleja el avance guardado (retomar tras abandonar)', async () => {
    const { obtener, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(insp.id, 'frontal', 'c1'))).toma;
    await repo.confirmarToma(t.id, 'u-cond', false);
    const v = await obtener.execute(CONDUCTOR, 's1');
    expect(v.angulos.find((a) => a.id === 'frontal')?.estado).toBe('confirmada');
    expect(v.faltan).toHaveLength(ANGULOS_OBLIGATORIOS.length - 1);
  });

  it('si la base falla, el error de la inspección sube tal cual (503)', async () => {
    const { obtener, repo } = escenario();
    repo.fallarEn('obtenerServicio', new ErrorInspeccion('NO_DISPONIBLE'));
    expect((await error(obtener.execute(CONDUCTOR, 's1')))?.getStatus()).toBe(503);
  });
});

describe('AbrirInspeccionUseCase', () => {
  it('con el servicio en inspeccion_inicial crea la cabecera y devuelve la vista', async () => {
    const { abrir, repo } = escenario();
    const v = await abrir.execute(CONDUCTOR, 's1');
    expect(v.iniciada).toBe(true);
    expect(v.cerrada).toBe(false);
    expect(await repo.obtenerInspeccion('s1')).not.toBeNull();
  });

  it('es idempotente: abrir dos veces no crea otra cabecera', async () => {
    const { abrir, repo } = escenario();
    await abrir.execute(CONDUCTOR, 's1');
    await abrir.execute(CONDUCTOR, 's1');
    expect(repo.llamadas.filter((l) => l === 'abrirInspeccion')).toHaveLength(1);
  });

  it('retomar tras abandonar: devuelve lo ya hecho, sin duplicar tomas', async () => {
    const { abrir, repo } = escenario();
    await abrir.execute(CONDUCTOR, 's1');
    const insp = (await repo.obtenerInspeccion('s1'))!;
    await repo.registrarToma(entradaToma(insp.id, 'frontal', 'c1'));
    const v = await abrir.execute(CONDUCTOR, 's1');
    expect(v.angulos.find((a) => a.id === 'frontal')?.estado).toBe('tomada');
    expect(await repo.listarTomas(insp.id)).toHaveLength(1);
  });

  it.each(['solicitado', 'conductor_asignado', 'en_camino_recogida', 'en_camino_lavadero', 'cancelado'])(
    'con el servicio en «%s» → 409 ESTADO_SERVICIO_INVALIDO y no crea nada',
    async (estado) => {
      const { abrir, repo } = escenario(estado);
      const e = await error(abrir.execute(CONDUCTOR, 's1'));
      expect(e?.getStatus()).toBe(409);
      expect(e).not.toBeNull();
      expect((e!.getResponse() as { code: string }).code).toBe('ESTADO_SERVICIO_INVALIDO');
      expect(repo.llamadas).not.toContain('abrirInspeccion');
    },
  );

  it('otro conductor → 404 sin tocar la base; cliente y administrador → 403', async () => {
    const { abrir, repo } = escenario();
    expect((await error(abrir.execute(OTRO, 's1')))?.getStatus()).toBe(404);
    expect((await error(abrir.execute(CLIENTE, 's1')))?.getStatus()).toBe(403);
    expect((await error(abrir.execute(ADMIN, 's1')))?.getStatus()).toBe(403);
    expect(repo.llamadas).not.toContain('abrirInspeccion');
  });

  it('una inspección ya cerrada se devuelve como está, aunque el servicio ya haya avanzado', async () => {
    const { abrir, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    for (const a of ANGULOS_OBLIGATORIOS) {
      const t = (await repo.registrarToma(entradaToma(insp.id, a, `clave-${a}`))).toma;
      await repo.confirmarToma(t.id, 'u-cond', false);
    }
    await repo.cerrarInspeccion(insp.id, 'u-cond', ANGULOS_OBLIGATORIOS, 1);
    repo.cambiarEstadoServicio('s1', 'en_camino_lavadero');
    const v = await abrir.execute(CONDUCTOR, 's1');
    expect(v.cerrada).toBe(true);
    expect(v.puedeCerrar).toBe(false);
  });
});
