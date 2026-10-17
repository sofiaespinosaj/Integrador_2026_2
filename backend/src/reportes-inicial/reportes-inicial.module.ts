import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AlmacenFotos } from '../inspecciones/application/almacen-fotos.js';
import { SupabaseAlmacenFotos } from '../inspecciones/infrastructure/supabase-almacen-fotos.js';
import { AgregarHallazgoManualUseCase } from './application/agregar-hallazgo-manual.use-case.js';
import { AjustarReporteUseCase } from './application/ajustar-reporte.use-case.js';
import { AuditarHallazgoUseCase } from './application/auditar-hallazgo.use-case.js';
import { CrearReporteUseCase } from './application/crear-reporte.use-case.js';
import { DetectorDanos } from './application/detector-danos.js';
import { EnviarReporteUseCase } from './application/enviar-reporte.use-case.js';
import { LectorFotos } from './application/lector-fotos.js';
import { ListarAvisosConductorUseCase } from './application/listar-avisos-conductor.use-case.js';
import { ListarPendientesClienteUseCase } from './application/listar-pendientes-cliente.use-case.js';
import { MarcarVistoUseCase } from './application/marcar-visto.use-case.js';
import { BandejaNotificaciones, NotificadorReporte } from './application/notificador-reporte.js';
import { ListarNotificacionesUseCase, MarcarNotificacionLeidaUseCase } from './application/notificaciones.use-cases.js';
import { ObtenerReporteUseCase } from './application/obtener-reporte.use-case.js';
import { ObtenerUrlFotoReporteUseCase } from './application/obtener-url-foto-reporte.use-case.js';
import { ColaAnalisis, ProcesadorReportes } from './application/procesador-reportes.service.js';
import { ReportesRepositorio } from './application/reportes.repositorio.js';
import { ResponderReporteUseCase } from './application/responder-reporte.use-case.js';
import { VERSION_PROMPT } from './domain/prompt-danos.js';
import { BarridoReportes } from './infrastructure/barrido-reportes.js';
import { ConfiguracionDanosToken, VARIABLES_DANOS, crearConfiguracionDanos } from './infrastructure/configuracion-danos.js';
import { LectorFotosUrlFirmada } from './infrastructure/lector-fotos-url-firmada.js';
import { LimitadorReportes } from './infrastructure/limitador-reportes.js';
import { PrecondicionReporteAceptado } from './infrastructure/precondicion-reporte-aceptado.js';
import { SupabaseNotificadorReporte } from './infrastructure/supabase-notificador-reporte.js';
import { SupabaseReportesRepositorio, crearClienteAdmin } from './infrastructure/supabase-reportes.repositorio.js';
import { ReportesInicialController } from './presentation/reportes-inicial.controller.js';
import { ReportesPendientesController } from './presentation/reportes-pendientes.controller.js';

// HU15 — Reporte de estado inicial con detección de daños. Registrar este módulo en AppModule es el aviso 4 (cambio mínimo).
//
// El DETECTOR va APAGADO por defecto (decisión de privacidad P9): sin llave, consentimiento ni modelo elegido no se manda ninguna foto a nadie y
// todo reporte nace en modo manual. El adaptador real (compatible con OpenAI) se enciende solo con `DANOS_IA_ACTIVA=true` y las tres VISION_*.
@Module({
  imports: [ConfigModule],
  controllers: [ReportesInicialController, ReportesPendientesController],
  providers: [
    { provide: ReportesRepositorio, useFactory: (config: ConfigService) => new SupabaseReportesRepositorio(crearClienteAdmin(config)), inject: [ConfigService] },
    { provide: AlmacenFotos, useClass: SupabaseAlmacenFotos },
    // HU15 · D13: notificaciones del reporte (tabla de la migración E, en Realtime).
    { provide: SupabaseNotificadorReporte, useFactory: (config: ConfigService) => new SupabaseNotificadorReporte(crearClienteAdmin(config)), inject: [ConfigService] },
    { provide: NotificadorReporte, useExisting: SupabaseNotificadorReporte },
    { provide: BandejaNotificaciones, useExisting: SupabaseNotificadorReporte },
    { provide: ListarNotificacionesUseCase, useFactory: (b: BandejaNotificaciones) => new ListarNotificacionesUseCase(b), inject: [BandejaNotificaciones] },
    { provide: MarcarNotificacionLeidaUseCase, useFactory: (b: BandejaNotificaciones) => new MarcarNotificacionLeidaUseCase(b), inject: [BandejaNotificaciones] },
    // Detector y límites según el entorno (T26): apagado salvo DANOS_IA_ACTIVA=true con las tres VISION_* completas y válidas. Se calcula una vez.
    {
      provide: ConfiguracionDanosToken,
      useFactory: (config: ConfigService) => ({ configuracion: crearConfiguracionDanos(Object.fromEntries(VARIABLES_DANOS.map((v) => [v, config.get<string>(v)]))) }),
      inject: [ConfigService],
    },
    { provide: DetectorDanos, useFactory: (c: ConfiguracionDanosToken) => c.configuracion.detector, inject: [ConfiguracionDanosToken] },
    { provide: LectorFotos, useFactory: (almacen: AlmacenFotos) => new LectorFotosUrlFirmada(almacen), inject: [AlmacenFotos] },
    {
      provide: ProcesadorReportes,
      useFactory: (repositorio: ReportesRepositorio, detector: DetectorDanos, lector: LectorFotos, c: ConfiguracionDanosToken) =>
        new ProcesadorReportes(repositorio, detector, lector, {
          limites: c.configuracion.limites,
          versionPrompt: VERSION_PROMPT,
          alertaMensualUsd: c.configuracion.alertaMensualUsd,
          precioUsdPorMillon: c.configuracion.precioUsdPorMillon,
        }),
      inject: [ReportesRepositorio, DetectorDanos, LectorFotos, ConfiguracionDanosToken],
    },
    // Los casos de uso piden la COLA (la abstracción): es el mismo procesador.
    { provide: ColaAnalisis, useExisting: ProcesadorReportes },
    // Candado hacia `en_camino_lavadero` (HU09 lo enchufa en su gancho de precondiciones; ver servicios.module.ts).
    { provide: PrecondicionReporteAceptado, useFactory: (repositorio: ReportesRepositorio) => new PrecondicionReporteAceptado(repositorio), inject: [ReportesRepositorio] },
    // Cupo de peticiones por usuario, en memoria (ver limitador-reportes.ts: se reinicia con el contenedor).
    { provide: LimitadorReportes, useFactory: () => new LimitadorReportes() },
    {
      provide: BarridoReportes,
      useFactory: (procesador: ProcesadorReportes, detector: DetectorDanos) => new BarridoReportes(procesador, detector),
      inject: [ProcesadorReportes, DetectorDanos],
    },
    // Con reloj o límites como parámetros: se arman con fábrica.
    { provide: ObtenerReporteUseCase, useFactory: (repo: ReportesRepositorio, cola: ColaAnalisis) => new ObtenerReporteUseCase(repo, cola), inject: [ReportesRepositorio, ColaAnalisis] },
    {
      provide: ResponderReporteUseCase,
      useFactory: (repo: ReportesRepositorio, notificador: NotificadorReporte) => new ResponderReporteUseCase(repo, undefined, notificador),
      inject: [ReportesRepositorio, NotificadorReporte],
    },
    {
      provide: EnviarReporteUseCase,
      useFactory: (repo: ReportesRepositorio, notificador: NotificadorReporte) => new EnviarReporteUseCase(repo, notificador),
      inject: [ReportesRepositorio, NotificadorReporte],
    },
    { provide: ListarPendientesClienteUseCase, useFactory: (repo: ReportesRepositorio) => new ListarPendientesClienteUseCase(repo), inject: [ReportesRepositorio] },
    CrearReporteUseCase,
    AuditarHallazgoUseCase,
    AgregarHallazgoManualUseCase,
    AjustarReporteUseCase,
    MarcarVistoUseCase,
    ListarAvisosConductorUseCase,
    ObtenerUrlFotoReporteUseCase,
  ],
  // Lo único que otro módulo necesita: la precondición del candado.
  exports: [PrecondicionReporteAceptado],
})
export class ReportesInicialModule {}
