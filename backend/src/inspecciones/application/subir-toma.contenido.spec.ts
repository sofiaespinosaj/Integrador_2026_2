import { ADVERTENCIAS, FALLAS_DURAS } from '../domain/problemas.js';
import { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import {
  AlmacenFotosMemoria,
  InspeccionesRepositorioMemoria,
  resultadoAceptable,
  ValidadorCalidadFalso,
} from '../testing/repositorio-en-memoria.js';
import { RevisorContenidoImagen, type ResultadoContenido } from './revisor-contenido-imagen.js';
import { SubirTomaUseCase } from './subir-toma.use-case.js';

// HU13 · revisión de contenido (visión) al subir una toma: si NO es un vehículo se agrega NO_ES_VEHICULO (aceptable, no bloquea); si la
// revisión no se pudo hacer o lanza, la foto sigue como si no existiera; una falla dura no gasta una llamada al servicio externo.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const CLAVE = '11111111-1111-4111-8111-111111111111';
const LIMPIO = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 7]);

class RevisorFalso extends RevisorContenidoImagen {
  recibidos: Buffer[] = [];
  constructor(private readonly respuesta: () => Promise<ResultadoContenido | null>) {
    super();
  }
  revisar(jpeg: Buffer): Promise<ResultadoContenido | null> {
    this.recibidos.push(jpeg);
    return this.respuesta();
  }
}

function escenario(respuesta: () => Promise<ResultadoContenido | null>, validador = new ValidadorCalidadFalso(resultadoAceptable(LIMPIO))) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond' });
  const almacen = new AlmacenFotosMemoria();
  const revisor = new RevisorFalso(respuesta);
  let n = 0;
  const caso = new SubirTomaUseCase(repo, almacen, validador, new LimitadorSubidas(20, 60_000, () => 0), () => `obj-${++n}`, undefined, revisor);
  const subir = () => caso.execute({ actor: CONDUCTOR, servicioId: 's1', archivo: Buffer.from([9, 9]), angulo: 'frontal', claveToma: CLAVE });
  return { repo, almacen, revisor, subir };
}

describe('SubirTomaUseCase · revisión de contenido', () => {
  it('un vehículo no agrega nada y la toma sigue aceptable; se revisa la foto LIMPIA, no la original', async () => {
    const { subir, revisor } = escenario(() => Promise.resolve({ esVehiculo: true }));
    const r = await subir();
    expect(r.foto.aceptable).toBe(true);
    expect(r.foto.problemas).toEqual([]);
    expect(revisor.recibidos).toHaveLength(1);
    expect(revisor.recibidos[0].equals(LIMPIO)).toBe(true);
  });

  it('si NO es un vehículo: se guarda igual, con la advertencia NO_ES_VEHICULO y aceptable = false (no bloquea)', async () => {
    const { subir, repo, almacen } = escenario(() => Promise.resolve({ esVehiculo: false }));
    const r = await subir();
    expect(r.nueva).toBe(true);
    expect(r.foto.aceptable).toBe(false);
    expect(r.foto.problemas.map((p) => p.codigo)).toEqual(['NO_ES_VEHICULO']);
    expect(r.foto.problemas[0].texto).toBe(ADVERTENCIAS.NO_ES_VEHICULO.texto);
    const insp = await repo.obtenerInspeccion('s1');
    const [toma] = await repo.listarTomas(insp!.id);
    expect(toma.aceptable).toBe(false);
    expect(almacen.objetos.size).toBe(1);
  });

  it('NO_ES_VEHICULO va primero y se suma a las advertencias de calidad', async () => {
    const validador = new ValidadorCalidadFalso({ ...resultadoAceptable(LIMPIO), aceptable: false, problemas: [ADVERTENCIAS.BORROSA] });
    const { subir } = escenario(() => Promise.resolve({ esVehiculo: false }), validador);
    const r = await subir();
    expect(r.foto.problemas.map((p) => p.codigo)).toEqual(['NO_ES_VEHICULO', 'BORROSA']);
  });

  it('una foto de calidad con advertencias que SÍ es un vehículo conserva solo sus advertencias', async () => {
    const validador = new ValidadorCalidadFalso({ ...resultadoAceptable(LIMPIO), aceptable: false, problemas: [ADVERTENCIAS.OSCURA] });
    const { subir } = escenario(() => Promise.resolve({ esVehiculo: true }), validador);
    const r = await subir();
    expect(r.foto.problemas.map((p) => p.codigo)).toEqual(['OSCURA']);
    expect(r.foto.aceptable).toBe(false);
  });

  it('si la revisión no se pudo hacer (null) la foto sigue como si no existiera', async () => {
    const { subir } = escenario(() => Promise.resolve(null));
    const r = await subir();
    expect(r.foto.aceptable).toBe(true);
    expect(r.foto.problemas).toEqual([]);
  });

  it('si la revisión LANZA, tampoco bloquea la subida', async () => {
    const { subir } = escenario(() => Promise.reject(new Error('el servicio se cayó')));
    const r = await subir();
    expect(r.nueva).toBe(true);
    expect(r.foto.aceptable).toBe(true);
  });

  it('una falla dura de calidad no llama al servicio externo (no se envía nada)', async () => {
    const dura = { guardable: false, limpio: null, aceptable: false, problemas: [FALLAS_DURAS.FOTO_ILEGIBLE], fallaDura: FALLAS_DURAS.FOTO_ILEGIBLE, metricas: null };
    const { subir, revisor } = escenario(() => Promise.resolve({ esVehiculo: true }), new ValidadorCalidadFalso(dura));
    await expect(subir()).rejects.toBeDefined();
    expect(revisor.recibidos).toHaveLength(0);
  });
});
