import { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import {
  AlmacenFotosMemoria,
  InspeccionesRepositorioMemoria,
  resultadoAceptable,
  ValidadorCalidadFalso,
} from '../testing/repositorio-en-memoria.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { SubirTomaUseCase } from './subir-toma.use-case.js';

// HU13 · T24 · RF-36, RF-37, RF-58. Si la subida a Storage funcionó y la base falló (o ya tenía esa toma), el objeto sobrante se
// BORRA; si ni el borrado se puede, se avisa con HUERFANO_PENDIENTE (sin la ruta ni nombres de archivo) para la limpieza de
// huérfanos. La base manda: un objeto sin fila no es evidencia, es basura con datos de un cliente.
const CLAVE_1 = '11111111-1111-4111-8111-111111111111';
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };

function escenario() {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
  const almacen = new AlmacenFotosMemoria();
  const avisos: string[] = [];
  const logger = { warn: (mensaje: string) => void avisos.push(mensaje) };
  const caso = new SubirTomaUseCase(
    repo,
    almacen,
    new ValidadorCalidadFalso(resultadoAceptable()),
    new LimitadorSubidas(20, 60_000, () => 0),
    () => 'obj-1',
    logger,
  );
  const subir = () => caso.execute({ actor: CONDUCTOR, servicioId: 's1', archivo: Buffer.from([9]), angulo: 'frontal', claveToma: CLAVE_1 });
  return { repo, almacen, avisos, subir };
}
const fallo = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error');
};
const code = (e: ErrorInspeccion) => (e.getResponse() as { code: string }).code;

describe('SubirTomaUseCase · compensación de Storage', () => {
  it('camino feliz: no borra nada y no avisa de nada', async () => {
    const { subir, almacen, avisos } = escenario();
    await subir();
    expect(almacen.borrados).toEqual([]);
    expect(almacen.objetos.size).toBe(1);
    expect(avisos).toEqual([]);
  });

  it('si la base falla DESPUÉS de subir, se borra el objeto una vez y el error original sube', async () => {
    const { subir, almacen, repo, avisos } = escenario();
    repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([503, 'NO_DISPONIBLE']);
    expect(almacen.borrados).toHaveLength(1);
    expect(almacen.objetos.size).toBe(0);
    expect(avisos).toEqual([]);
  });

  it('el objeto borrado es el que se acababa de subir', async () => {
    const { subir, almacen, repo } = escenario();
    repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
    await fallo(subir());
    expect(almacen.borrados[0]).toMatch(/^insp-\d+\/obj-1\.jpg$/);
  });

  it('un error crudo de la base (sin traducir) se traduce a su ErrorInspeccion y también limpia el objeto', async () => {
    const { subir, almacen, repo } = escenario();
    repo.fallarEn('registrarToma', { code: 'H1302', message: 'demasiados_intentos' });
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([409, 'DEMASIADOS_INTENTOS']);
    expect(almacen.objetos.size).toBe(0);
  });

  it('una carrera entre dos inspecciones con la misma clave (23505) → 409 CLAVE_TOMA_NO_VALIDA y se limpia el objeto', async () => {
    const { subir, almacen, repo } = escenario();
    repo.fallarEn('registrarToma', { code: '23505', message: 'duplicate key ... "inspeccion_fotos_clave_toma_uq"' });
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([409, 'CLAVE_TOMA_NO_VALIDA']);
    expect(almacen.objetos.size).toBe(0);
  });

  it('un error desconocido de la base → 503 (nunca 500) y limpia el objeto', async () => {
    const { subir, almacen, repo } = escenario();
    repo.fallarEn('registrarToma', new Error('conexión caída con detalles internos'));
    const e = await fallo(subir());
    expect(e.getStatus()).toBe(503);
    expect(JSON.stringify(e.getResponse())).not.toMatch(/conexión|internos/);
    expect(almacen.objetos.size).toBe(0);
  });

  it('si la base ya tenía esa toma (carrera: repetida), se borra el objeto sobrante y se devuelve lo guardado', async () => {
    const { subir, almacen, repo } = escenario();
    const original = repo.registrarToma.bind(repo);
    // Otra petición se adelantó: la base ya tiene la toma y responde «repetida».
    repo.registrarToma = async (entrada) => {
      await original({ ...entrada, ruta: `${entrada.inspeccionId}/la-que-quedo.jpg` });
      return original(entrada);
    };
    const r = await subir();
    expect(r.nueva).toBe(false);
    expect(r.foto.repetida).toBe(true);
    expect(almacen.borrados).toHaveLength(1);
    expect(almacen.borrados[0]).toMatch(/obj-1\.jpg$/);
  });

  describe('si ni el borrado se puede hacer', () => {
    it('el error original sigue siendo el que sube (el aviso no lo pisa)', async () => {
      const { subir, almacen, repo } = escenario();
      repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
      almacen.fallos.borrar = true;
      const e = await fallo(subir());
      expect(code(e)).toBe('NO_DISPONIBLE');
    });

    it('se avisa UNA vez con HUERFANO_PENDIENTE y el id de la inspección', async () => {
      const { subir, almacen, repo, avisos } = escenario();
      repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
      almacen.fallos.borrar = true;
      await fallo(subir());
      const insp = (await repo.obtenerInspeccion('s1'))!;
      expect(avisos).toEqual([`HUERFANO_PENDIENTE inspeccion=${insp.id}`]);
    });

    it('el aviso NO lleva la ruta, el nombre del archivo, la clave ni el ángulo', async () => {
      const { subir, almacen, repo, avisos } = escenario();
      repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
      almacen.fallos.borrar = true;
      await fallo(subir());
      expect(avisos.join(' ')).not.toMatch(/obj-|\.jpg|jpg|ruta|path|1111|frontal/i);
    });

    it('también avisa cuando el borrado falla en el caso «repetida»', async () => {
      const { subir, almacen, repo, avisos } = escenario();
      const original = repo.registrarToma.bind(repo);
      repo.registrarToma = async (entrada) => {
        await original({ ...entrada, ruta: `${entrada.inspeccionId}/la-que-quedo.jpg` });
        return original(entrada);
      };
      almacen.fallos.borrar = true;
      const r = await subir();
      expect(r.nueva).toBe(false);
      expect(avisos).toHaveLength(1);
      expect(avisos[0]).toMatch(/^HUERFANO_PENDIENTE inspeccion=/);
    });
  });

  it('si Storage falla al SUBIR no hay nada que limpiar: no se intenta borrar ni se avisa', async () => {
    const { subir, almacen, avisos } = escenario();
    almacen.fallos.subir = true;
    await fallo(subir());
    expect(almacen.borrados).toEqual([]);
    expect(avisos).toEqual([]);
  });
});
