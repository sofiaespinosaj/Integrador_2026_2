import { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import {
  AlmacenFotosMemoria,
  InspeccionesRepositorioMemoria,
  resultadoAceptable,
  ValidadorCalidadFalso,
} from '../testing/repositorio-en-memoria.js';
import { RevisorContenidoImagen, type ResultadoContenido } from './revisor-contenido-imagen.js';
import { SubirTomaUseCase } from './subir-toma.use-case.js';

// HU18 · CA-5, RH18-12, D2 — SIN IA. La revisión de contenido con un modelo de visión es de la inspección INICIAL (HU13). La inspección FINAL
// no envía ninguna foto a un proveedor externo, aunque VISION_* esté configurada: el revisor ni se llama y nunca agrega NO_ES_VEHICULO.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const CLAVE = '11111111-1111-4111-8111-111111111111';
const LIMPIO = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 7]);

class RevisorEspia extends RevisorContenidoImagen {
  llamadas = 0;
  revisar(): Promise<ResultadoContenido | null> {
    this.llamadas += 1;
    return Promise.resolve({ esVehiculo: false }); // si se llamara, marcaría la foto como «no es un vehículo»
  }
}

function escenario(estadoServicio: string) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: estadoServicio, conductorUserId: 'u-cond' });
  const revisor = new RevisorEspia();
  let n = 0;
  const caso = new SubirTomaUseCase(
    repo,
    new AlmacenFotosMemoria(),
    new ValidadorCalidadFalso(resultadoAceptable(LIMPIO)),
    new LimitadorSubidas(20, 60_000, () => 0),
    () => `obj-${++n}`,
    undefined,
    revisor,
  );
  const subir = (tipo?: 'inicial' | 'final') =>
    caso.execute({ actor: CONDUCTOR, servicioId: 's1', archivo: Buffer.from([9, 9]), angulo: 'frontal', claveToma: CLAVE, ...(tipo ? { tipo } : {}) });
  return { revisor, subir };
}

describe('revisión de contenido con visión: solo la inspección inicial', () => {
  it('la FINAL no llama al revisor de visión (ninguna foto sale a un proveedor externo)', async () => {
    const { revisor, subir } = escenario('en_camino_regreso');
    await subir('final');
    expect(revisor.llamadas).toBe(0);
  });

  it('la FINAL no agrega NO_ES_VEHICULO ni deja la toma como no aceptable por contenido', async () => {
    const { subir } = escenario('en_camino_regreso');
    const r = await subir('final');
    expect(r.foto.aceptable).toBe(true);
    expect(r.foto.problemas.map((p) => p.codigo)).not.toContain('NO_ES_VEHICULO');
  });

  it('no regresión: la INICIAL (con o sin tipo explícito) sigue revisando el contenido como en HU13', async () => {
    const a = escenario('inspeccion_inicial');
    const r = await a.subir('inicial');
    expect(a.revisor.llamadas).toBe(1);
    expect(r.foto.problemas.map((p) => p.codigo)).toContain('NO_ES_VEHICULO');
    const b = escenario('inspeccion_inicial');
    await b.subir();
    expect(b.revisor.llamadas).toBe(1);
  });
});
