import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AbrirInspeccionFinalUseCase } from './application/abrir-inspeccion-final.use-case.js';
import { AbrirInspeccionUseCase } from './application/abrir-inspeccion.use-case.js';
import { AlmacenFotos } from './application/almacen-fotos.js';
import { CerrarInspeccionFinalUseCase } from './application/cerrar-inspeccion-final.use-case.js';
import { CerrarInspeccionUseCase } from './application/cerrar-inspeccion.use-case.js';
import { ConfirmarTomaUseCase } from './application/confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from './application/descartar-toma.use-case.js';
import { InspeccionesRepositorio } from './application/inspecciones.repositorio.js';
import { ObtenerFotoInicialGuiaUseCase } from './application/obtener-foto-inicial-guia.use-case.js';
import { ObtenerInspeccionFinalUseCase } from './application/obtener-inspeccion-final.use-case.js';
import { ObtenerInspeccionUseCase } from './application/obtener-inspeccion.use-case.js';
import { ObtenerUrlFotoUseCase } from './application/obtener-url-foto.use-case.js';
import { RegistrarExcepcionUseCase } from './application/registrar-excepcion.use-case.js';
import { RetirarExcepcionUseCase } from './application/retirar-excepcion.use-case.js';
import { SubirTomaUseCase } from './application/subir-toma.use-case.js';
import { RevisorContenidoDesactivado, RevisorContenidoImagen } from './application/revisor-contenido-imagen.js';
import { ValidadorCalidadImagen } from './application/validador-calidad-imagen.js';
import { LimitadorSubidas } from './infrastructure/limitador-subidas.js';
import { RevisorContenidoVision } from './infrastructure/revisor-contenido-vision.js';
import { SupabaseAlmacenFotos } from './infrastructure/supabase-almacen-fotos.js';
import { SupabaseInspeccionesRepositorio } from './infrastructure/supabase-inspecciones.repositorio.js';
import { ValidadorCalidadEnTrabajador } from './infrastructure/validador-calidad-en-trabajador.js';
import { PrecondicionInspeccionFinalCerrada } from './infrastructure/precondicion-inspeccion-final-cerrada.js';
import { InspeccionFinalController } from './presentation/inspeccion-final.controller.js';
import { InspeccionesController } from './presentation/inspecciones.controller.js';

// HU13 — Inspección fotográfica guiada del conductor. Registrar este módulo en AppModule es el aviso 6 (T30).
@Module({
  imports: [ConfigModule],
  controllers: [InspeccionesController, InspeccionFinalController],
  // HU18: la precondición del candado hacia `vehiculo_entregado` la consume ServiciosModule (HU09), como la de HU15.
  exports: [PrecondicionInspeccionFinalCerrada],
  providers: [
    { provide: InspeccionesRepositorio, useClass: SupabaseInspeccionesRepositorio },
    { provide: AlmacenFotos, useClass: SupabaseAlmacenFotos },
    // El análisis corre en un pool de worker_threads (no en el hilo principal); Nest lo apaga al cerrar la aplicación
    // (onModuleDestroy). Se crea sin abrir ningún trabajador hasta la primera foto.
    { provide: ValidadorCalidadImagen, useFactory: () => new ValidadorCalidadEnTrabajador() },
    // Cupo de subidas por conductor, en memoria (ver limitador-subidas.ts: se reinicia con el contenedor).
    { provide: LimitadorSubidas, useFactory: () => new LimitadorSubidas() },
    // Revisión de contenido con visión (¿es un vehículo?). Solo se activa con VISION_API_KEY, VISION_BASE_URL y VISION_MODEL, y sin
    // VISION_ACTIVA=false; apagada no envía nada a nadie.
    {
      provide: RevisorContenidoImagen,
      useFactory: (config: ConfigService) => {
        const llave = config.get<string>('VISION_API_KEY');
        const baseUrl = config.get<string>('VISION_BASE_URL');
        const modelo = config.get<string>('VISION_MODEL');
        if (!llave || !baseUrl || !modelo || config.get<string>('VISION_ACTIVA') === 'false') return new RevisorContenidoDesactivado();
        return new RevisorContenidoVision({ baseUrl, modelo, llave });
      },
      inject: [ConfigService],
    },
    {
      provide: SubirTomaUseCase,
      useFactory: (
        repositorio: InspeccionesRepositorio,
        almacen: AlmacenFotos,
        validador: ValidadorCalidadImagen,
        limitador: LimitadorSubidas,
        revisor: RevisorContenidoImagen,
      ) => new SubirTomaUseCase(repositorio, almacen, validador, limitador, undefined, undefined, revisor),
      inject: [InspeccionesRepositorio, AlmacenFotos, ValidadorCalidadImagen, LimitadorSubidas, RevisorContenidoImagen],
    },
    AbrirInspeccionUseCase,
    ObtenerInspeccionUseCase,
    ConfirmarTomaUseCase,
    DescartarTomaUseCase,
    CerrarInspeccionUseCase,
    ObtenerUrlFotoUseCase,
    // HU18: inspección FINAL. Subir, confirmar, descartar y URL son LOS MISMOS casos de uso de arriba (reciben el tipo); el cupo de subidas
    // por conductor es uno solo. El de cierre lleva un logger con valor por defecto, así que se construye con una fábrica.
    AbrirInspeccionFinalUseCase,
    ObtenerInspeccionFinalUseCase,
    RegistrarExcepcionUseCase,
    RetirarExcepcionUseCase,
    ObtenerFotoInicialGuiaUseCase,
    { provide: PrecondicionInspeccionFinalCerrada, useFactory: (repositorio: InspeccionesRepositorio) => new PrecondicionInspeccionFinalCerrada(repositorio), inject: [InspeccionesRepositorio] },
    { provide: CerrarInspeccionFinalUseCase, useFactory: (repositorio: InspeccionesRepositorio) => new CerrarInspeccionFinalUseCase(repositorio), inject: [InspeccionesRepositorio] },
  ],
})
export class InspeccionesModule {}
