import { ANGULOS_OBLIGATORIOS } from '../domain/plantilla-angulos.js';
import { AlmacenFotosMemoria, entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import type { ErrorInspeccion } from './errores-inspeccion.js';
import { ObtenerFotoInicialGuiaUseCase } from './obtener-foto-inicial-guia.use-case.js';

// HU18 · T22 · RH18-20 a RH18-23, D7, D17, CA-6, CA-7, CA-35. La foto INICIAL del mismo ángulo como guía al capturar la final: URL firmada de
// 180 s, solo para el conductor asignado, atada a la inspección final. Sin foto inicial NO es un error: `disponible: false`.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLIENTE = { rol: 'cliente', userId: 'u-cli' };
const FRONTAL = ANGULOS_OBLIGATORIOS[0];
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as ErrorInspeccion).code;
  }
  return null;
};

async function escenario(opciones: { inicial?: 'cerrada' | 'abierta' | 'ninguna'; final?: boolean; estado?: string } = {}) {
  const { inicial = 'cerrada', final = true, estado = 'en_camino_regreso' } = opciones;
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado, conductorUserId: 'u-cond' });
  let rutaInicial = '';
  if (inicial !== 'ninguna') {
    const ini = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(ini.id, FRONTAL, '10000000-0000-4000-8000-000000000000'))).toma;
    rutaInicial = t.ruta;
    await repo.confirmarToma(t.id, 'u', false);
    if (inicial === 'cerrada') await repo.cerrarInspeccion(ini.id, 'u', [FRONTAL], 1);
  }
  if (final) await repo.abrirInspeccion('s1', 'final');
  const almacen = new AlmacenFotosMemoria();
  return { repo, almacen, rutaInicial, caso: new ObtenerFotoInicialGuiaUseCase(repo, almacen) };
}

describe('ObtenerFotoInicialGuiaUseCase', () => {
  it('con foto inicial confirmada devuelve una URL firmada de 180 s, y firma la ruta de la INICIAL (no se registra ni se devuelve la ruta)', async () => {
    const { caso, almacen, rutaInicial } = await escenario();
    const r = await caso.execute(CONDUCTOR, 's1', FRONTAL);
    expect(r).toEqual({ disponible: true, url: expect.stringContaining('https://'), expiraEnSegundos: 180 });
    expect(almacen.firmadas).toEqual([{ ruta: rutaInicial, segundos: 180 }]);
    // El doble de Storage mete la ruta dentro de su URL de mentira; lo que importa es que la respuesta no trae la ruta como dato aparte.
    expect(Object.keys(r).sort()).toEqual(['disponible', 'expiraEnSegundos', 'url']);
  });

  it('ángulo sin foto inicial → disponible: false, sin error y sin firmar nada', async () => {
    const { caso, almacen } = await escenario();
    expect(await caso.execute(CONDUCTOR, 's1', ANGULOS_OBLIGATORIOS[1])).toEqual({ disponible: false });
    expect(almacen.firmadas).toEqual([]);
  });

  it('servicio sin inspección inicial, o con la inicial sin cerrar → disponible: false (D17)', async () => {
    for (const inicial of ['ninguna', 'abierta'] as const) {
      const { caso, almacen } = await escenario({ inicial });
      expect(await caso.execute(CONDUCTOR, 's1', FRONTAL)).toEqual({ disponible: false });
      expect(almacen.firmadas).toEqual([]);
    }
  });

  it('la final no está abierta → el mismo 404; ángulo que no es de la plantilla → ANGULO_NO_VALIDO', async () => {
    const { caso } = await escenario({ final: false });
    expect(await code(caso.execute(CONDUCTOR, 's1', FRONTAL))).toBe('NO_ENCONTRADO');
    const abierta = await escenario();
    expect(await code(abierta.caso.execute(CONDUCTOR, 's1', 'no_existe'))).toBe('ANGULO_NO_VALIDO');
    for (const malo of ['', undefined, 5, '__proto__']) expect(await code(abierta.caso.execute(CONDUCTOR, 's1', malo as never))).toBe('ANGULO_NO_VALIDO');
  });

  it('conductor no asignado o servicio inexistente → el mismo 404 y NINGUNA URL; cliente y admin → 403 (CA-7)', async () => {
    const { caso, almacen } = await escenario();
    expect(await code(caso.execute(OTRO, 's1', FRONTAL))).toBe('NO_ENCONTRADO');
    expect(await code(caso.execute(CONDUCTOR, 'no-existe', FRONTAL))).toBe('NO_ENCONTRADO');
    expect(await code(caso.execute(CLIENTE, 's1', FRONTAL))).toBe('PROHIBIDO');
    expect(await code(caso.execute(ADMIN, 's1', FRONTAL))).toBe('PROHIBIDO');
    expect(almacen.firmadas).toEqual([]);
  });

  it('si Storage falla responde ALMACENAMIENTO_NO_DISPONIBLE sin el error crudo', async () => {
    const { caso, almacen } = await escenario();
    almacen.fallos.firmar = true;
    const e = await caso.execute(CONDUCTOR, 's1', FRONTAL).catch((x) => x);
    expect(e.code).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    almacen.firmar = async () => {
      throw new Error('bucket inspecciones-fotos/ruta-secreta.jpg');
    };
    const e2 = await caso.execute(CONDUCTOR, 's1', FRONTAL).catch((x) => x);
    expect(e2.code).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(JSON.stringify(e2.getResponse())).not.toMatch(/secreta|bucket|\.jpg/);
  });
});
