import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
import { SupabaseAlmacenFotos } from './infrastructure/supabase-almacen-fotos.js';
import { SupabaseInspeccionesRepositorio } from './infrastructure/supabase-inspecciones.repositorio.js';
import { ValidadorCalidadEnTrabajador } from './infrastructure/validador-calidad-en-trabajador.js';
import { InspeccionesController } from './presentation/inspecciones.controller.js';

// HU13 — Inspección fotográfica guiada del conductor. Registrar este módulo en AppModule es el aviso 6 (T30).
@Module({
  imports: [ConfigModule],
  controllers: [InspeccionesController],
  providers: [
    { provide: InspeccionesRepositorio, useClass: SupabaseInspeccionesRepositorio },
    { provide: AlmacenFotos, useClass: SupabaseAlmacenFotos },
    // El análisis corre en un pool de worker_threads (no en el hilo principal); Nest lo apaga al cerrar la aplicación
    // (onModuleDestroy). Se crea sin abrir ningún trabajador hasta la primera foto.
    { provide: ValidadorCalidadImagen, useFactory: () => new ValidadorCalidadEnTrabajador() },
    // Cupo de subidas por conductor, en memoria (ver limitador-subidas.ts: se reinicia con el contenedor).
    { provide: LimitadorSubidas, useFactory: () => new LimitadorSubidas() },
    {
      provide: SubirTomaUseCase,
      useFactory: (repositorio: InspeccionesRepositorio, almacen: AlmacenFotos, validador: ValidadorCalidadImagen, limitador: LimitadorSubidas) =>
        new SubirTomaUseCase(repositorio, almacen, validador, limitador),
      inject: [InspeccionesRepositorio, AlmacenFotos, ValidadorCalidadImagen, LimitadorSubidas],
    },
    AbrirInspeccionUseCase,
    ObtenerInspeccionUseCase,
    ConfirmarTomaUseCase,
    DescartarTomaUseCase,
    CerrarInspeccionUseCase,
    ObtenerUrlFotoUseCase,
  ],
})
export class InspeccionesModule {}
