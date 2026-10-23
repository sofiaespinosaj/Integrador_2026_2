import { Test } from '@nestjs/testing';
import { AbrirInspeccionFinalUseCase } from './application/abrir-inspeccion-final.use-case.js';
import { AlmacenFotos } from './application/almacen-fotos.js';
import { CerrarInspeccionFinalUseCase } from './application/cerrar-inspeccion-final.use-case.js';
import { ConfirmarTomaUseCase } from './application/confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from './application/descartar-toma.use-case.js';
import { InspeccionesRepositorio } from './application/inspecciones.repositorio.js';
import { ObtenerFotoInicialGuiaUseCase } from './application/obtener-foto-inicial-guia.use-case.js';
import { ObtenerInspeccionFinalUseCase } from './application/obtener-inspeccion-final.use-case.js';
import { ObtenerUrlFotoUseCase } from './application/obtener-url-foto.use-case.js';
import { RegistrarExcepcionUseCase } from './application/registrar-excepcion.use-case.js';
import { RetirarExcepcionUseCase } from './application/retirar-excepcion.use-case.js';
import { SubirTomaUseCase } from './application/subir-toma.use-case.js';
import { InspeccionesModule } from './inspecciones.module.js';
import { InspeccionFinalController } from './presentation/inspeccion-final.controller.js';
import { InspeccionesController } from './presentation/inspecciones.controller.js';
import { AlmacenFotosMemoria, InspeccionesRepositorioMemoria } from './testing/repositorio-en-memoria.js';

// HU18 · T23. El cableado del módulo con la inspección final: ambos controladores y todos los casos de uso se resuelven, y los casos de
// subir, confirmar, descartar y URL son LOS MISMOS de la inicial (una sola instancia, un solo cupo de subidas por conductor).
async function compilar() {
  return Test.createTestingModule({ imports: [InspeccionesModule] })
    .overrideProvider(InspeccionesRepositorio)
    .useValue(new InspeccionesRepositorioMemoria())
    .overrideProvider(AlmacenFotos)
    .useValue(new AlmacenFotosMemoria())
    .compile();
}

describe('InspeccionesModule con la inspección final', () => {
  it('resuelve los dos controladores y los casos de uso nuevos', async () => {
    const modulo = await compilar();
    expect(modulo.get(InspeccionesController)).toBeInstanceOf(InspeccionesController);
    expect(modulo.get(InspeccionFinalController)).toBeInstanceOf(InspeccionFinalController);
    for (const caso of [
      AbrirInspeccionFinalUseCase,
      ObtenerInspeccionFinalUseCase,
      RegistrarExcepcionUseCase,
      RetirarExcepcionUseCase,
      CerrarInspeccionFinalUseCase,
      ObtenerFotoInicialGuiaUseCase,
    ]) {
      expect(modulo.get(caso)).toBeInstanceOf(caso);
    }
    await modulo.close();
  });

  it('los casos nuevos usan el MISMO repositorio y almacén del módulo', async () => {
    const modulo = await compilar();
    const repo = modulo.get(InspeccionesRepositorio);
    for (const caso of [AbrirInspeccionFinalUseCase, ObtenerInspeccionFinalUseCase, RegistrarExcepcionUseCase, RetirarExcepcionUseCase, CerrarInspeccionFinalUseCase, ObtenerFotoInicialGuiaUseCase]) {
      expect((modulo.get(caso) as unknown as Record<string, unknown>).repositorio, caso.name).toBe(repo);
    }
    expect((modulo.get(ObtenerFotoInicialGuiaUseCase) as unknown as Record<string, unknown>).almacen).toBe(modulo.get(AlmacenFotos));
    await modulo.close();
  });

  it('la inicial y la final comparten la misma instancia de subir, confirmar, descartar y URL (un solo cupo de subidas)', async () => {
    const modulo = await compilar();
    const final = modulo.get(InspeccionFinalController) as unknown as Record<string, unknown>;
    const inicial = modulo.get(InspeccionesController) as unknown as Record<string, unknown>;
    expect(final.subirToma).toBe(inicial.subirToma);
    expect(final.confirmarToma).toBe(inicial.confirmarToma);
    expect(final.descartarToma).toBe(inicial.descartarToma);
    expect(final.obtenerUrlFoto).toBe(inicial.obtenerUrlFoto);
    expect(final.subirToma).toBe(modulo.get(SubirTomaUseCase));
    expect(final.confirmarToma).toBe(modulo.get(ConfirmarTomaUseCase));
    expect(final.descartarToma).toBe(modulo.get(DescartarTomaUseCase));
    expect(final.obtenerUrlFoto).toBe(modulo.get(ObtenerUrlFotoUseCase));
    await modulo.close();
  });
});
