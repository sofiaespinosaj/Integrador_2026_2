import { ANGULOS_OBLIGATORIOS } from '../domain/plantilla-angulos.js';
import { entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { AbrirInspeccionFinalUseCase } from './abrir-inspeccion-final.use-case.js';
import type { ErrorInspeccion } from './errores-inspeccion.js';
import { ObtenerInspeccionFinalUseCase } from './obtener-inspeccion-final.use-case.js';

// HU18 · T19 · RH18-01 a 03, RH18-80 a 82, RH18-89, CA-1, CA-2, CA-14, CA-15, CA-36. Abrir (idempotente) y leer la inspección final.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLIENTE = { rol: 'cliente', userId: 'u-cli' };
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
  return { repo, abrir: new AbrirInspeccionFinalUseCase(repo), obtener: new ObtenerInspeccionFinalUseCase(repo) };
}

describe('AbrirInspeccionFinal', () => {
  it('crea la final en curso, devuelve la vista y es idempotente (misma inspección, sin duplicar)', async () => {
    const { abrir, repo } = escenario();
    const a = await abrir.execute(CONDUCTOR, 's1');
    expect(a).toMatchObject({ servicioId: 's1', iniciada: true, cerrada: false, puedeCerrar: false });
    const id = (await repo.obtenerInspeccion('s1', 'final'))!.id;
    const b = await abrir.execute(CONDUCTOR, 's1');
    expect(b.iniciada).toBe(true);
    expect((await repo.obtenerInspeccion('s1', 'final'))!.id).toBe(id);
    expect(await repo.obtenerInspeccion('s1')).toBeNull(); // la inicial no se crea
  });

  it('con el servicio fuera de en_camino_regreso → ESTADO_SERVICIO_INVALIDO_FINAL y no crea nada (CA-2)', async () => {
    for (const estado of ['inspeccion_inicial', 'lavado_terminado', 'vehiculo_entregado', 'servicio_finalizado']) {
      const { abrir, repo } = escenario(estado);
      expect(await code(abrir.execute(CONDUCTOR, 's1'))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
      expect(await repo.obtenerInspeccion('s1', 'final')).toBeNull();
    }
  });

  it('una final YA cerrada se devuelve tal cual aunque el servicio haya avanzado (es una lectura)', async () => {
    const { abrir, repo } = escenario();
    const f = await repo.abrirInspeccion('s1', 'final');
    for (const a of ANGULOS_OBLIGATORIOS) await repo.confirmarToma((await repo.registrarToma(entradaToma(f.id, a, `${a}-k`))).toma.id, 'u', false);
    await repo.cerrarInspeccionFinal({ inspeccionId: f.id, actorUserId: 'u', obligatorios: [...ANGULOS_OBLIGATORIOS], opcionales: [], version: 1, maxActivas: 3 });
    repo.cambiarEstadoServicio('s1', 'vehiculo_entregado');
    expect((await abrir.execute(CONDUCTOR, 's1')).cerrada).toBe(true);
  });

  it('acceso: conductor ajeno o servicio inexistente → el mismo 404; cliente y admin → 403', async () => {
    const { abrir } = escenario();
    expect(await code(abrir.execute(OTRO, 's1'))).toBe('NO_ENCONTRADO');
    expect(await code(abrir.execute(CONDUCTOR, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await code(abrir.execute(CLIENTE, 's1'))).toBe('PROHIBIDO');
    expect(await code(abrir.execute(ADMIN, 's1'))).toBe('PROHIBIDO');
  });
});

describe('ObtenerInspeccionFinal', () => {
  it('sin abrir: vista vacía con los ángulos y sin crear nada', async () => {
    const { obtener, repo } = escenario();
    const v = await obtener.execute(CONDUCTOR, 's1');
    expect(v.iniciada).toBe(false);
    expect(v.angulos.length).toBeGreaterThan(0);
    expect(await repo.obtenerInspeccion('s1', 'final')).toBeNull();
  });

  it('funciona en cualquier estado del servicio (lectura)', async () => {
    const { obtener } = escenario('vehiculo_entregado');
    expect((await obtener.execute(CONDUCTOR, 's1')).iniciada).toBe(false);
  });

  it('muestra los ángulos con foto inicial como tales (la base de comparación es la inicial cerrada)', async () => {
    const { obtener, repo } = escenario();
    const ini = await repo.abrirInspeccion('s1');
    for (const a of ANGULOS_OBLIGATORIOS) await repo.confirmarToma((await repo.registrarToma(entradaToma(ini.id, a, `${a}-i`))).toma.id, 'u', false);
    await repo.cerrarInspeccion(ini.id, 'u', [...ANGULOS_OBLIGATORIOS], 1);
    const v = await obtener.execute(CONDUCTOR, 's1');
    expect(v.angulos.filter((a) => a.tieneFotoInicial).length).toBe(ANGULOS_OBLIGATORIOS.length);
  });

  it('el conductor NO recibe las horas; el admin SÍ (D19) y solo lee', async () => {
    const { obtener, repo } = escenario();
    repo.definirHitos('s1', { enCaminoRegresoAt: '2026-10-21T10:00:00Z', cerradaAt: '2026-10-21T10:10:00Z' });
    expect('hitos' in (await obtener.execute(CONDUCTOR, 's1'))).toBe(false);
    expect((await obtener.execute(ADMIN, 's1')).hitos).toMatchObject({ segundos: 600 });
    expect(repo.llamadas.filter((l) => l === 'obtenerHitos').length).toBe(1);
  });

  it('el cliente recibe 403 y no se consulta nada; conductor ajeno → 404 (CA-14)', async () => {
    const { obtener, repo } = escenario();
    const antes = repo.llamadas.length;
    expect(await code(obtener.execute(CLIENTE, 's1'))).toBe('PROHIBIDO');
    expect(repo.llamadas.slice(antes)).toEqual(['obtenerServicio']);
    expect(await code(obtener.execute(OTRO, 's1'))).toBe('NO_ENCONTRADO');
  });
});
