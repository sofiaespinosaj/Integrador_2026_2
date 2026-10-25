import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AlmacenFotos } from '../inspecciones/application/almacen-fotos.js';
import { SupabaseAlmacenFotos } from '../inspecciones/infrastructure/supabase-almacen-fotos.js';
import { LectorFotos } from '../reportes-inicial/application/lector-fotos.js';
import { LectorFotosUrlFirmada } from '../reportes-inicial/infrastructure/lector-fotos-url-firmada.js';
import { ComparadorEstadoVehiculo } from './application/comparador-estado-vehiculo.js';
import {
  AgregarDiferenciaUseCase,
  AuditarDiferenciaUseCase,
  ConfirmarReporteUseCase,
  CrearReporteUseCase,
  MarcarAnguloUseCase,
  MarcarSinDiferenciasUseCase,
  ObtenerReporteUseCase,
  ObtenerUrlFotoUseCase,
} from './application/casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from './application/casos-de-uso-validacion.js';
import { ComparativosRepositorio } from './application/comparativos.repositorio.js';
import { DecisionIaPorServicio } from './application/decision-ia-por-servicio.js';
import { NotificadorComparativo } from './application/notificador-comparativo.js';
import { ColaComparativos, ProcesadorComparativos } from './application/procesador-comparativos.service.js';
import { ObtenerEstadoReporteUseCase, SenalCobroHu19, SenalCobroSql } from './application/senal-cobro.js';
import { VERSION_PROMPT_COMPARATIVO } from './domain/prompt-comparativo.js';
import { BarridoComparativos } from './infrastructure/barrido-comparativos.js';
import { ConfiguracionComparativoToken, VARIABLES_COMPARATIVO, crearConfiguracionComparativo } from './infrastructure/configuracion-comparativo.js';
import { LimitadorComparativos } from './infrastructure/limitador-comparativos.js';
import { PrecondicionReporteComparativoValidado } from './infrastructure/precondicion-reporte-comparativo-validado.js';
import { SupabaseComparativosRepositorio, crearClienteAdmin } from './infrastructure/supabase-comparativos.repositorio.js';
import { SupabaseNotificadorComparativo } from './infrastructure/supabase-notificador-comparativo.js';
import { ReportesComparativoController } from './presentation/reportes-comparativo.controller.js';

// HU19 — Reporte comparativo inicial vs. final. Registrar este módulo en AppModule es el aviso 9 (cambio mínimo).
//
// La IA va APAGADA por defecto (decisión de privacidad): el comparador real se enciende SOLO con el `.env` (DANOS_IA_ACTIVA, COMPARATIVO_IA_ACTIVA, las tres
// VISION_* y COMPARATIVO_PROMPT_CALIBRADO), y se aplica por cuenta con COMPARATIVO_IA_CLIENTES_PERMITIDOS (vacía = a ningún servicio). Con la IA apagada todo reporte
// nace en modo manual y no se manda ninguna foto a nadie. Este módulo NO edita nada de la inspección final: el reporte nace por el barrido y por el POST de la app.
@Module({
  imports: [ConfigModule],
  controllers: [ReportesComparativoController],
  providers: [
    { provide: ComparativosRepositorio, useFactory: (config: ConfigService) => new SupabaseComparativosRepositorio(crearClienteAdmin(config)), inject: [ConfigService] },
    { provide: AlmacenFotos, useClass: SupabaseAlmacenFotos },
    // Avisos del reporte en la tabla «notificaciones» de HU15 (guardarlos nunca hace fallar la operación).
    { provide: NotificadorComparativo, useFactory: (config: ConfigService) => new SupabaseNotificadorComparativo(crearClienteAdmin(config)), inject: [ConfigService] },
    // Comparador y límites según el entorno: apagado salvo que estén TODAS las condiciones de RH19-31. Se calcula una vez.
    {
      provide: ConfiguracionComparativoToken,
      useFactory: (config: ConfigService) => ({ configuracion: crearConfiguracionComparativo(Object.fromEntries(VARIABLES_COMPARATIVO.map((v) => [v, config.get<string>(v)]))) }),
      inject: [ConfigService],
    },
    { provide: ComparadorEstadoVehiculo, useFactory: (c: ConfiguracionComparativoToken) => c.configuracion.comparador, inject: [ConfiguracionComparativoToken] },
    { provide: LectorFotos, useFactory: (almacen: AlmacenFotos) => new LectorFotosUrlFirmada(almacen), inject: [AlmacenFotos] },
    {
      provide: ProcesadorComparativos,
      useFactory: (repo: ComparativosRepositorio, comparador: ComparadorEstadoVehiculo, lector: LectorFotos, c: ConfiguracionComparativoToken) =>
        new ProcesadorComparativos(repo, comparador, lector, { limites: c.configuracion.limites, versionPrompt: VERSION_PROMPT_COMPARATIVO }),
      inject: [ComparativosRepositorio, ComparadorEstadoVehiculo, LectorFotos, ConfiguracionComparativoToken],
    },
    // Los casos de uso piden la COLA (la abstracción): es el mismo procesador.
    { provide: ColaComparativos, useExisting: ProcesadorComparativos },
    // La ÚNICA fuente de «¿se usa la IA en este servicio?», para el POST y para el barrido.
    {
      provide: DecisionIaPorServicio,
      useFactory: (comparador: ComparadorEstadoVehiculo, c: ConfiguracionComparativoToken) => new DecisionIaPorServicio(comparador, (id) => c.configuracion.iaPermitidaParaCliente(id)),
      inject: [ComparadorEstadoVehiculo, ConfiguracionComparativoToken],
    },
    // Cupo de peticiones por usuario, en memoria (se reinicia con el contenedor).
    { provide: LimitadorComparativos, useFactory: () => new LimitadorComparativos() },
    {
      provide: BarridoComparativos,
      useFactory: (repo: ComparativosRepositorio, decision: DecisionIaPorServicio, cola: ColaComparativos, procesador: ProcesadorComparativos) =>
        new BarridoComparativos(repo, decision, cola, procesador),
      inject: [ComparativosRepositorio, DecisionIaPorServicio, ColaComparativos, ProcesadorComparativos],
    },
    { provide: CrearReporteUseCase, useFactory: (repo: ComparativosRepositorio, d: DecisionIaPorServicio, cola: ColaComparativos) => new CrearReporteUseCase(repo, d, cola), inject: [ComparativosRepositorio, DecisionIaPorServicio, ColaComparativos] },
    { provide: ObtenerReporteUseCase, useFactory: (repo: ComparativosRepositorio, cola: ColaComparativos) => new ObtenerReporteUseCase(repo, cola), inject: [ComparativosRepositorio, ColaComparativos] },
    { provide: ObtenerUrlFotoUseCase, useFactory: (repo: ComparativosRepositorio, almacen: AlmacenFotos) => new ObtenerUrlFotoUseCase(repo, almacen), inject: [ComparativosRepositorio, AlmacenFotos] },
    { provide: AuditarDiferenciaUseCase, useFactory: (repo: ComparativosRepositorio) => new AuditarDiferenciaUseCase(repo), inject: [ComparativosRepositorio] },
    { provide: AgregarDiferenciaUseCase, useFactory: (repo: ComparativosRepositorio) => new AgregarDiferenciaUseCase(repo), inject: [ComparativosRepositorio] },
    { provide: MarcarAnguloUseCase, useFactory: (repo: ComparativosRepositorio) => new MarcarAnguloUseCase(repo), inject: [ComparativosRepositorio] },
    { provide: MarcarSinDiferenciasUseCase, useFactory: (repo: ComparativosRepositorio) => new MarcarSinDiferenciasUseCase(repo), inject: [ComparativosRepositorio] },
    { provide: ConfirmarReporteUseCase, useFactory: (repo: ComparativosRepositorio, n: NotificadorComparativo) => new ConfirmarReporteUseCase(repo, n), inject: [ComparativosRepositorio, NotificadorComparativo] },
    { provide: ResponderReporteUseCase, useFactory: (repo: ComparativosRepositorio, n: NotificadorComparativo) => new ResponderReporteUseCase(repo, n), inject: [ComparativosRepositorio, NotificadorComparativo] },
    { provide: ObtenerEstadoReporteUseCase, useFactory: (repo: ComparativosRepositorio) => new ObtenerEstadoReporteUseCase(repo), inject: [ComparativosRepositorio] },
    // Candado hacia vehiculo_entregado (capa 1): lo registra ServiciosModule en PRECONDICIONES_TRANSICION (aviso 4).
    { provide: PrecondicionReporteComparativoValidado, useFactory: (repo: ComparativosRepositorio) => new PrecondicionReporteComparativoValidado(repo), inject: [ComparativosRepositorio] },
    // Contrato con HU21 (pago): la señal de cobro, para que Natalia la inyecte sin importar el repositorio.
    { provide: SenalCobroHu19, useFactory: (repo: ComparativosRepositorio) => new SenalCobroSql(repo), inject: [ComparativosRepositorio] },
    { provide: ResolverDesacuerdoUseCase, useFactory: (repo: ComparativosRepositorio, n: NotificadorComparativo) => new ResolverDesacuerdoUseCase(repo, n), inject: [ComparativosRepositorio, NotificadorComparativo] },
  ],
  // 19-B exporta la señal de cobro para HU21 y la precondición del candado de entrega para ServiciosModule.
  exports: [SenalCobroHu19, PrecondicionReporteComparativoValidado],
})
export class ReportesComparativoModule {}
