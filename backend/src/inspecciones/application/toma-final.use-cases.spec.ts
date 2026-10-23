import { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import { AlmacenFotosMemoria, entradaToma, InspeccionesRepositorioMemoria, resultadoAceptable, ValidadorCalidadFalso } from '../testing/repositorio-en-memoria.js';
import { ConfirmarTomaUseCase } from './confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from './descartar-toma.use-case.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { ObtenerUrlFotoUseCase } from './obtener-url-foto.use-case.js';
import { SubirTomaUseCase } from './subir-toma.use-case.js';

// HU18 · T17 · RH18-10 a 14, RH18-30, CA-3, CA-4, CA-16. Subir, confirmar, descartar y pedir la URL de una toma de la inspección FINAL:
// mismas reglas que la inicial, pero con el servicio en `en_camino_regreso` y sobre la inspección de tipo final. La inicial NO cambia.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLAVE = '11111111-1111-4111-8111-111111111111';
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as ErrorInspeccion).code;
  }
  return null;
};

function escenario(estado = 'en_camino_regreso') {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado, conductorUserId: 'u-cond' });
  const almacen = new AlmacenFotosMemoria();
  const validador = new ValidadorCalidadFalso(resultadoAceptable());
  let n = 0;
  const subirCaso = new SubirTomaUseCase(repo, almacen, validador, new LimitadorSubidas(20, 60_000, () => 0), () => `obj-${++n}`);
  const subir = (parcial: Partial<Parameters<SubirTomaUseCase['execute']>[0]> = {}) =>
    subirCaso.execute({ actor: CONDUCTOR, servicioId: 's1', archivo: Buffer.from([1]), angulo: 'frontal', claveToma: CLAVE, tipo: 'final', ...parcial });
  return { repo, almacen, subir, confirmar: new ConfirmarTomaUseCase(repo), descartar: new DescartarTomaUseCase(repo), url: new ObtenerUrlFotoUseCase(repo, almacen) };
}

describe('SubirToma con tipo final', () => {
  it('abre la inspección FINAL al vuelo (la inicial no se toca) y guarda la toma en ella', async () => {
    const { subir, repo } = escenario();
    const r = await subir();
    expect(r.nueva).toBe(true);
    const fin = await repo.obtenerInspeccion('s1', 'final');
    expect(fin).not.toBeNull();
    expect(await repo.obtenerInspeccion('s1')).toBeNull();
    expect((await repo.listarTomas(fin!.id)).length).toBe(1);
  });

  it('con el servicio en inspeccion_inicial responde ESTADO_SERVICIO_INVALIDO_FINAL (409) y no sube ni guarda nada', async () => {
    const { subir, repo, almacen } = escenario('inspeccion_inicial');
    expect(await code(subir())).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    expect(almacen.objetos.size).toBe(0);
    expect(await repo.obtenerInspeccion('s1', 'final')).toBeNull();
  });

  it('en cualquier otro estado distinto de en_camino_regreso también', async () => {
    for (const estado of ['lavado_terminado', 'vehiculo_entregado', 'en_lavadero']) {
      expect(await code(escenario(estado).subir())).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    }
  });

  it('SIN tipo (la inicial) sigue exigiendo inspeccion_inicial, con su propio código', async () => {
    const { subir } = escenario('en_camino_regreso');
    expect(await code(subir({ tipo: undefined }))).toBe('ESTADO_SERVICIO_INVALIDO');
    const inicial = escenario('inspeccion_inicial');
    expect((await inicial.subir({ tipo: undefined })).nueva).toBe(true);
    expect(await inicial.repo.obtenerInspeccion('s1')).not.toBeNull();
    expect(await inicial.repo.obtenerInspeccion('s1', 'final')).toBeNull();
  });

  it('el tope de tomas por ángulo y la idempotencia por clave funcionan igual', async () => {
    const { subir } = escenario();
    const a = await subir();
    const b = await subir();
    expect(a.nueva).toBe(true);
    expect(b.nueva).toBe(false);
    expect(b.foto.id).toBe(a.foto.id);
  });
});

describe('Confirmar, descartar y URL con tipo final', () => {
  async function conToma() {
    const e = escenario();
    const { foto } = await e.subir();
    return { ...e, fotoId: foto.id };
  }

  it('confirma la toma de la final y la deja confirmada', async () => {
    const { confirmar, fotoId } = await conToma();
    const r = await confirmar.execute(CONDUCTOR, 's1', fotoId, false, 'final');
    expect(r.foto.estado).toBe('confirmada');
  });

  it('SIN tipo no encuentra la toma de la final (busca en la inicial): mismo 404', async () => {
    const { confirmar, descartar, url, fotoId } = await conToma();
    expect(await code(confirmar.execute(CONDUCTOR, 's1', fotoId, false))).toBe('NO_ENCONTRADO');
    expect(await code(descartar.execute(CONDUCTOR, 's1', fotoId))).toBe('NO_ENCONTRADO');
    expect(await code(url.execute(CONDUCTOR, 's1', fotoId))).toBe('NO_ENCONTRADO');
  });

  it('con el servicio fuera de en_camino_regreso confirmar y descartar responden el código de la final', async () => {
    const { confirmar, descartar, repo, fotoId } = await conToma();
    repo.cambiarEstadoServicio('s1', 'lavado_terminado');
    expect(await code(confirmar.execute(CONDUCTOR, 's1', fotoId, false, 'final'))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    expect(await code(descartar.execute(CONDUCTOR, 's1', fotoId, 'final'))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
  });

  it('descarta una toma no confirmada de la final', async () => {
    const { descartar, fotoId } = await conToma();
    expect((await descartar.execute(CONDUCTOR, 's1', fotoId, 'final')).foto.estado).toBe('descartada');
  });

  it('la URL firmada de la final la piden el conductor asignado y el admin (180 s); el cliente y otro conductor no', async () => {
    const { url, almacen, fotoId } = await conToma();
    expect((await url.execute(CONDUCTOR, 's1', fotoId, 'final')).expiraEnSegundos).toBe(180);
    expect((await url.execute(ADMIN, 's1', fotoId, 'final')).expiraEnSegundos).toBe(180);
    expect(almacen.firmadas.length).toBe(2);
    expect(await code(url.execute({ rol: 'cliente', userId: 'c' }, 's1', fotoId, 'final'))).toBe('PROHIBIDO');
    expect(await code(url.execute({ rol: 'conductor', userId: 'otro' }, 's1', fotoId, 'final'))).toBe('NO_ENCONTRADO');
  });

  it('una toma de la final no se puede pedir con la ruta de otro servicio', async () => {
    const { url, repo, fotoId } = await conToma();
    repo.agregarServicio({ id: 's2', estado: 'en_camino_regreso', conductorUserId: 'u-cond' });
    await repo.abrirInspeccion('s2', 'final');
    expect(await code(url.execute(CONDUCTOR, 's2', fotoId, 'final'))).toBe('NO_ENCONTRADO');
  });
});

describe('no regresión: la inicial por defecto', () => {
  it('confirmar y URL sin tipo siguen funcionando sobre la inspección inicial', async () => {
    const repo = new InspeccionesRepositorioMemoria();
    repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
    const insp = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE))).toma;
    expect((await new ConfirmarTomaUseCase(repo).execute(CONDUCTOR, 's1', t.id, false)).foto.estado).toBe('confirmada');
    expect((await new ObtenerUrlFotoUseCase(repo, new AlmacenFotosMemoria()).execute(CONDUCTOR, 's1', t.id)).expiraEnSegundos).toBe(180);
  });
});
