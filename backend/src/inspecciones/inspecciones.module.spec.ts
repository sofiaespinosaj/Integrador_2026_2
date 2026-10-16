import { Test } from '@nestjs/testing';
import { AbrirInspeccionUseCase } from './application/abrir-inspeccion.use-case.js';
import { AlmacenFotos } from './application/almacen-fotos.js';
import { CerrarInspeccionUseCase } from './application/cerrar-inspeccion.use-case.js';
import { ConfirmarTomaUseCase } from './application/confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from './application/descartar-toma.use-case.js';
import { InspeccionesRepositorio } from './application/inspecciones.repositorio.js';
import { ObtenerInspeccionUseCase } from './application/obtener-inspeccion.use-case.js';
import { ObtenerUrlFotoUseCase } from './application/obtener-url-foto.use-case.js';
import { SubirTomaUseCase } from './application/subir-toma.use-case.js';
import { ValidadorCalidadImagen } from './application/validador-calidad-imagen.js';
import { LimitadorSubidas } from './infrastructure/limitador-subidas.js';
import { ValidadorCalidadEnTrabajador } from './infrastructure/validador-calidad-en-trabajador.js';
import { InspeccionesModule } from './inspecciones.module.js';
import { InspeccionesController } from './presentation/inspecciones.controller.js';
import { AlmacenFotosMemoria, InspeccionesRepositorioMemoria } from './testing/repositorio-en-memoria.js';

// HU13 · T29. El cableado del módulo: todo se resuelve, el validador real es el pool de worker_threads (sin abrir ningún trabajador
// hasta la primera foto) y Nest lo apaga al cerrar. La base y Storage se sustituyen por los dobles en memoria.
async function compilar() {
  return Test.createTestingModule({ imports: [InspeccionesModule] })
    .overrideProvider(InspeccionesRepositorio)
    .useValue(new InspeccionesRepositorioMemoria())
    .overrideProvider(AlmacenFotos)
    .useValue(new AlmacenFotosMemoria())
    .compile();
}

describe('InspeccionesModule', () => {
  it('resuelve el controlador y los siete casos de uso', async () => {
    const modulo = await compilar();
    expect(modulo.get(InspeccionesController)).toBeInstanceOf(InspeccionesController);
    for (const caso of [
      AbrirInspeccionUseCase,
      ObtenerInspeccionUseCase,
      SubirTomaUseCase,
      ConfirmarTomaUseCase,
      DescartarTomaUseCase,
      CerrarInspeccionUseCase,
      ObtenerUrlFotoUseCase,
    ]) {
      expect(modulo.get(caso)).toBeInstanceOf(caso);
    }
    await modulo.close();
  });

  it('el validador de calidad es el pool de worker_threads, y el cupo de subidas es el del diseño', async () => {
    const modulo = await compilar();
    expect(modulo.get(ValidadorCalidadImagen)).toBeInstanceOf(ValidadorCalidadEnTrabajador);
    expect(modulo.get(LimitadorSubidas)).toBeInstanceOf(LimitadorSubidas);
    await modulo.close();
  });

  it('al cerrar la aplicación se apaga el pool de trabajadores', async () => {
    const modulo = await compilar();
    const pool = modulo.get(ValidadorCalidadImagen) as ValidadorCalidadEnTrabajador;
    await modulo.close();
    await expect(pool.validar(Buffer.from([1]), 'apaisada')).rejects.toThrow();
  });

  it('el caso de uso de subir recibe el MISMO repositorio, almacén y validador del módulo', async () => {
    const modulo = await compilar();
    const caso = modulo.get(SubirTomaUseCase) as unknown as Record<string, unknown>;
    expect(caso.repositorio).toBe(modulo.get(InspeccionesRepositorio));
    expect(caso.almacen).toBe(modulo.get(AlmacenFotos));
    expect(caso.validador).toBe(modulo.get(ValidadorCalidadImagen));
    expect(caso.limitador).toBe(modulo.get(LimitadorSubidas));
    await modulo.close();
  });
});
