import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import { AlmacenFotosMemoria, entradaToma, InspeccionesRepositorioMemoria } from './repositorio-en-memoria.js';

// HU13 · T22 (apoyo). Los casos de uso se prueban contra estos dobles, así que los dobles deben comportarse como la base real:
// mismas reglas que hu13_registrar_toma, hu13_cerrar_inspeccion y los triggers de la migración B. Si esto fuera más permisivo que
// la base, las pruebas de los casos de uso darían falsa confianza.
const codigo = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'sin error';
  } catch (e) {
    return e instanceof ErrorInspeccion ? e.code : `otro: ${String(e)}`;
  }
};
const CLAVE_1 = '11111111-1111-4111-8111-111111111111';
const CLAVE_2 = '22222222-2222-4222-8222-222222222222';
const CLAVE_3 = '33333333-3333-4333-8333-333333333333';

function nuevo() {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u1' });
  return repo;
}

describe('InspeccionesRepositorioMemoria · se comporta como la base', () => {
  it('abrirInspeccion es idempotente por servicio', async () => {
    const repo = nuevo();
    const a = await repo.abrirInspeccion('s1');
    const b = await repo.abrirInspeccion('s1');
    expect(a.id).toBe(b.id);
    expect(a.estado).toBe('en_curso');
    expect(await repo.obtenerInspeccion('s1')).toEqual(a);
  });

  it('un servicio o una inspección que no existen devuelven null', async () => {
    const repo = nuevo();
    expect(await repo.obtenerServicio('nada')).toBeNull();
    expect(await repo.obtenerInspeccion('s1')).toBeNull();
    expect(await repo.obtenerToma('nada')).toBeNull();
    expect(await repo.buscarTomaPorClave(CLAVE_1)).toBeNull();
  });

  it('registrarToma: intento 1, estado subida, y devuelve copias (modificarlas no altera la «base»)', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    const { repetida, toma } = await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1));
    expect(repetida).toBe(false);
    expect([toma.intento, toma.estado, toma.conAdvertencias]).toEqual([1, 'subida', false]);
    toma.estado = 'confirmada';
    expect((await repo.obtenerToma(toma.id))?.estado).toBe('subida');
  });

  it('registrarToma es idempotente por clave; con otro ángulo u otra inspección → CLAVE_TOMA_NO_VALIDA', async () => {
    const repo = nuevo();
    repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u2' });
    const i1 = await repo.abrirInspeccion('s1');
    const i2 = await repo.abrirInspeccion('s2');
    const primera = await repo.registrarToma(entradaToma(i1.id, 'frontal', CLAVE_1));
    const otra = await repo.registrarToma(entradaToma(i1.id, 'frontal', CLAVE_1));
    expect(otra.repetida).toBe(true);
    expect(otra.toma.id).toBe(primera.toma.id);
    expect(await codigo(repo.registrarToma(entradaToma(i1.id, 'trasera', CLAVE_1)))).toBe('CLAVE_TOMA_NO_VALIDA');
    expect(await codigo(repo.registrarToma(entradaToma(i2.id, 'frontal', CLAVE_1)))).toBe('CLAVE_TOMA_NO_VALIDA');
  });

  it('repetir un ángulo reemplaza la toma vigente (confirmada o no) y sube el intento', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    const t1 = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1))).toma;
    await repo.confirmarToma(t1.id, 'u1', false);
    const t2 = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_2))).toma;
    expect(t2.intento).toBe(2);
    expect((await repo.obtenerToma(t1.id))?.estado).toBe('reemplazada');
    const t3 = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_3))).toma;
    expect(t3.intento).toBe(3);
    expect((await repo.obtenerToma(t2.id))?.estado).toBe('reemplazada');
    expect((await repo.listarTomas(insp.id)).filter((t) => t.estado === 'subida' || t.estado === 'confirmada')).toHaveLength(1);
  });

  it('el tope de intentos se valida dentro (DEMASIADOS_INTENTOS) y la toma rechazada no cambia nada', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    await repo.registrarToma({ ...entradaToma(insp.id, 'frontal', CLAVE_1), maxIntentos: 2 });
    await repo.registrarToma({ ...entradaToma(insp.id, 'frontal', CLAVE_2), maxIntentos: 2 });
    expect(await codigo(repo.registrarToma({ ...entradaToma(insp.id, 'frontal', CLAVE_3), maxIntentos: 2 }))).toBe('DEMASIADOS_INTENTOS');
    const tomas = await repo.listarTomas(insp.id);
    expect(tomas).toHaveLength(2);
    expect(tomas.filter((t) => t.estado === 'subida')).toHaveLength(1); // la 2.ª sigue vigente
  });

  it('una inspección cerrada no admite tomas nuevas (INSPECCION_CERRADA), pero un reintento con la misma clave sí devuelve lo guardado', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1))).toma;
    await repo.confirmarToma(t.id, 'u1', false);
    expect((await repo.cerrarInspeccion(insp.id, 'u1', ['frontal'], 1)).cerrada).toBe(true);
    expect(await codigo(repo.registrarToma(entradaToma(insp.id, 'trasera', CLAVE_2)))).toBe('INSPECCION_CERRADA');
    expect((await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1))).repetida).toBe(true);
  });

  it('confirmar y descartar siguen las transiciones de la migración B', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1))).toma;
    const c = await repo.confirmarToma(t.id, 'u1', true);
    expect([c.estado, c.conAdvertencias]).toEqual(['confirmada', true]);
    expect(await codigo(repo.descartarToma(t.id))).toBe('FOTO_YA_CONFIRMADA');
    const u = (await repo.registrarToma(entradaToma(insp.id, 'trasera', CLAVE_2))).toma;
    expect((await repo.descartarToma(u.id)).estado).toBe('descartada');
    expect(await codigo(repo.confirmarToma(u.id, 'u1', false))).toBe('FOTO_NO_VIGENTE');
    expect(await codigo(repo.confirmarToma('inexistente', 'u1', false))).toBe('NO_ENCONTRADO');
  });

  it('cerrar: faltan obligatorios → no cierra; con todos → cierra, descarta las subidas pendientes y es idempotente', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    const a = (await repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1))).toma;
    const pendiente = (await repo.registrarToma(entradaToma(insp.id, 'baul', CLAVE_2))).toma;
    expect(await repo.cerrarInspeccion(insp.id, 'u1', ['frontal', 'trasera'], 1)).toEqual({ cerrada: false, faltan: ['frontal', 'trasera'], repetida: false });
    await repo.confirmarToma(a.id, 'u1', false);
    expect(await repo.cerrarInspeccion(insp.id, 'u1', ['frontal'], 1)).toEqual({ cerrada: true, faltan: [], repetida: false });
    expect((await repo.obtenerToma(pendiente.id))?.estado).toBe('descartada');
    expect((await repo.obtenerInspeccion('s1'))?.estado).toBe('cerrada');
    expect((await repo.obtenerInspeccion('s1'))?.versionPlantilla).toBe(1);
    expect(await repo.cerrarInspeccion(insp.id, 'u1', ['frontal'], 1)).toEqual({ cerrada: true, faltan: [], repetida: true });
  });

  it('se le puede forzar un fallo en un método (para probar la compensación)', async () => {
    const repo = nuevo();
    const insp = await repo.abrirInspeccion('s1');
    repo.fallarEn('registrarToma', new ErrorInspeccion('NO_DISPONIBLE'));
    expect(await codigo(repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1)))).toBe('NO_DISPONIBLE');
    repo.fallarEn('registrarToma', null);
    expect(await codigo(repo.registrarToma(entradaToma(insp.id, 'frontal', CLAVE_1)))).toBe('sin error');
  });
});

describe('AlmacenFotosMemoria', () => {
  it('guarda una copia, firma con la vigencia pedida y borra', async () => {
    const almacen = new AlmacenFotosMemoria();
    const bytes = Buffer.from([1, 2, 3]);
    await almacen.subir('a/b.jpg', bytes);
    bytes[0] = 99;
    expect([...almacen.objetos.get('a/b.jpg')!]).toEqual([1, 2, 3]);
    expect(await almacen.firmar('a/b.jpg', 180)).toContain('180');
    await almacen.borrar('a/b.jpg');
    expect(almacen.objetos.has('a/b.jpg')).toBe(false);
    expect(almacen.borrados).toEqual(['a/b.jpg']);
  });

  it('puede fallar al subir, al borrar o al firmar con ALMACENAMIENTO_NO_DISPONIBLE', async () => {
    const almacen = new AlmacenFotosMemoria();
    almacen.fallos = { subir: true, borrar: true, firmar: true };
    expect(await codigo(almacen.subir('x', Buffer.alloc(1)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(await codigo(almacen.borrar('x'))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(await codigo(almacen.firmar('x', 1))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
  });
});
