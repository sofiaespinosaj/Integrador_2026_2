import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServiciosGateway } from './application/servicios.gateway.js';
import { SupabaseServiciosGateway } from './infrastructure/supabase-servicios.gateway.js';
import { GetCatalogoUseCase } from './application/get-catalogo.use-case.js';
import { ListarVehiculosSeleccionablesUseCase } from './application/listar-vehiculos-seleccionables.use-case.js';
import { ObtenerReglasUseCase } from './application/obtener-reglas.use-case.js';
import { ActualizarServicioUseCase } from './application/actualizar-servicio.use-case.js';
import { CancelacionRepositorio } from './application/cancelacion.repositorio.js';
import { CancelarServicioUseCase } from './application/cancelar-servicio.use-case.js';
import { CotizarCancelacionUseCase } from './application/cotizar-cancelacion.use-case.js';
import { NotificadorCancelacion } from './application/notificador-cancelacion.js';
import { CrearServicioUseCase } from './application/crear-servicio.use-case.js';
import { ListarServiciosUseCase } from './application/listar-servicios.use-case.js';
import { ObtenerServicioUseCase } from './application/obtener-servicio.use-case.js';
import { ObtenerTrazabilidadClienteUseCase } from './application/obtener-trazabilidad-cliente.use-case.js';
import { ObtenerTrazabilidadAdminUseCase } from './application/obtener-trazabilidad-admin.use-case.js';
import { ObtenerTrackingServicioUseCase } from './application/obtener-tracking-servicio.use-case.js';
import { AdminTrazabilidadController } from './presentation/admin-trazabilidad.controller.js';
import { TrazabilidadRepositorio } from './application/trazabilidad.repositorio.js';
import { SupabaseTrazabilidadRepositorio } from './infrastructure/supabase-trazabilidad.repositorio.js';
import { Reloj } from './domain/reloj.js';
import { ServiciosRepositorio } from './domain/servicios.repositorio.js';
import { SupabaseServiciosRepositorio } from './infrastructure/supabase-servicios.repositorio.js';
import { RelojSistema } from './infrastructure/reloj-sistema.js';
import { NotificadorCancelacionRegistro } from './infrastructure/notificador-cancelacion-registro.js';
import { SupabaseCancelacionRepositorio } from './infrastructure/supabase-cancelacion.repositorio.js';
import { CancelacionServicioController } from './presentation/cancelacion-servicio.controller.js';
import { ServiciosController } from './presentation/servicios.controller.js';
import { CambiarEstadoServicioUseCase } from './application/cambiar-estado-servicio.use-case.js';
import { FinalizarServicioConformeUseCase } from './application/finalizar-servicio-conforme.use-case.js';
import { MotorEstadosGateway } from './application/motor-estados.gateway.js';
import { PRECONDICIONES_TRANSICION } from './application/precondiciones-transicion.js';
import { SupabaseMotorEstadosGateway } from './infrastructure/supabase-motor-estados.gateway.js';
import { TransicionServicioController } from './presentation/transicion-servicio.controller.js';
import { ListarVehiculosUseCase } from '../vehiculos/application/listar-vehiculos.use-case.js';
import { VehiculosRepositorio } from '../vehiculos/domain/vehiculos.gateway.js';
import { SupabaseVehiculosRepositorio } from '../vehiculos/infrastructure/supabase-vehiculos.repositorio.js';
// HU08: asignación automática de conductores
import { RedisService } from '../common/redis/redis.service.js';
import { AsignacionService } from './application/asignacion.service.js';
import { AsignacionBroadcastGateway } from './application/asignacion-broadcast.gateway.js';
import { SupabaseAsignacionBroadcastGateway } from './infrastructure/supabase-asignacion-broadcast.gateway.js';
import { AsignacionCron } from './infrastructure/asignacion.cron.js';
import { AsignacionController } from './presentation/asignacion.controller.js';
// HU10: correo al cliente con conductor asignado (reutiliza TwilioNotificationService).
import { VerificacionesModule } from '../verificaciones/verificaciones.module.js';
// HU16: llegada a lavadero, inicio de lavado, evidencias continuas y finalización
import { RegistrarLlegadaLavaderoUseCase } from './application/registrar-llegada-lavadero.use-case.js';
import { IniciarLavadoUseCase } from './application/iniciar-lavado.use-case.js';
import { RegistrarEvidenciaAdicionalUseCase } from './application/registrar-evidencia-adicional.use-case.js';
import { FinalizarLavadoUseCase } from './application/finalizar-lavado.use-case.js';
import { EvidenciasLavadoRepositorio } from './domain/evidencias-lavado.repositorio.js';
import { SupabaseEvidenciasLavadoRepositorio } from './infrastructure/supabase-evidencias-lavado.repositorio.js';
// HU17: consulta de evidencias para el cliente
import { ListarEvidenciasClienteUseCase } from './application/listar-evidencias-cliente.use-case.js';
// HU15: precondición del candado hacia `en_camino_lavadero` (reporte de estado inicial aceptado por el cliente).
import { PrecondicionReporteAceptado } from '../reportes-inicial/infrastructure/precondicion-reporte-aceptado.js';
import { ReportesInicialModule } from '../reportes-inicial/reportes-inicial.module.js';
// HU18: precondición del candado hacia `vehiculo_entregado` (inspección final cerrada). Mismo patrón que la de HU15.
import { PrecondicionInspeccionFinalCerrada } from '../inspecciones/infrastructure/precondicion-inspeccion-final-cerrada.js';
import { InspeccionesModule } from '../inspecciones/inspecciones.module.js';
// HU19: precondición del candado hacia `vehiculo_entregado` (reporte comparativo validado o resuelto). Va DESPUÉS de la de la inspección final.
import { PrecondicionReporteComparativoValidado } from '../reportes-comparativo/infrastructure/precondicion-reporte-comparativo-validado.js';
import { ReportesComparativoModule } from '../reportes-comparativo/reportes-comparativo.module.js';
import { AdminDashboardModule } from '../admin-dashboard/admin-dashboard.module.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { CrearServicioConPagoUseCase } from './application/crear-servicio-con-pago.use-case.js';
// HU44 (RF-15): el cron de asignación pregunta qué conductores tienen foto cuando la regla está activa.
import { PerfilFotoModule } from '../perfil-foto/perfil-foto.module.js';
import { CryptoBancarioService } from '../datos-bancarios/application/crypto-bancario.service.js';
import { DevolucionesController } from './presentation/devoluciones.controller.js';
import { CotizarDevolucionUseCase } from './application/cotizar-devolucion.use-case.js';
import { RadicarDevolucionUseCase } from './application/radicar-devolucion.use-case.js';
import { NotificadorDevolucionAdminService } from './application/notificador-devolucion-admin.service.js';

@Module({
  imports: [ConfigModule, VerificacionesModule, ReportesInicialModule, InspeccionesModule, ReportesComparativoModule, AdminDashboardModule, PagosModule, PerfilFotoModule],
  controllers: [ServiciosController, CancelacionServicioController, TransicionServicioController, AdminTrazabilidadController, AsignacionController, DevolucionesController],
  providers: [
    {
      provide: ServiciosGateway,
      useClass: SupabaseServiciosGateway,
    },
    GetCatalogoUseCase,
    ListarVehiculosSeleccionablesUseCase,
    ObtenerReglasUseCase,
    CrearServicioUseCase,
    CrearServicioConPagoUseCase,
    ListarServiciosUseCase,
    ObtenerServicioUseCase,
    ActualizarServicioUseCase,
    CancelarServicioUseCase,
    // HU42: Solicitudes de devolución por cancelación anticipada o tardía
    CryptoBancarioService,
    CotizarDevolucionUseCase,
    RadicarDevolucionUseCase,
    NotificadorDevolucionAdminService,
    // HU29: cotizar y cancelar sobre las funciones de la base; el notificador solo registra el evento (HU23 pondrá el push).
    CotizarCancelacionUseCase,
    { provide: CancelacionRepositorio, useClass: SupabaseCancelacionRepositorio },
    { provide: NotificadorCancelacion, useClass: NotificadorCancelacionRegistro },
    // HU09: el motor de transición. Las precondiciones de otras HU se enchufan en esta lista: HU15 (reporte aceptado → en_camino_lavadero); la de HU22
    // (pago y entrega → servicio_finalizado) llegará aquí.
    CambiarEstadoServicioUseCase,
    { provide: MotorEstadosGateway, useClass: SupabaseMotorEstadosGateway },
    // HU22: finalización conforme, acreditación de saldo y cierre
    FinalizarServicioConformeUseCase,
    // HU16: llegada al lavadero, inicio de lavado, evidencias continuas y finalización
    RegistrarLlegadaLavaderoUseCase,
    IniciarLavadoUseCase,
    RegistrarEvidenciaAdicionalUseCase,
    FinalizarLavadoUseCase,
    { provide: EvidenciasLavadoRepositorio, useClass: SupabaseEvidenciasLavadoRepositorio },
    // HU17: evidencias para el cliente
    ListarEvidenciasClienteUseCase,
    {
      provide: PRECONDICIONES_TRANSICION,
      useFactory: (reporteAceptado: PrecondicionReporteAceptado, inspeccionFinal: PrecondicionInspeccionFinalCerrada, reporteComparativo: PrecondicionReporteComparativoValidado) => [
        reporteAceptado,
        inspeccionFinal,
        reporteComparativo,
      ],
      inject: [PrecondicionReporteAceptado, PrecondicionInspeccionFinalCerrada, PrecondicionReporteComparativoValidado],
    },
    // HU09: trazabilidad del cliente.
    ObtenerTrazabilidadClienteUseCase,
    // HU12: datos espaciales y tracking del servicio.
    ObtenerTrackingServicioUseCase,
    ObtenerTrazabilidadAdminUseCase,
    { provide: TrazabilidadRepositorio, useClass: SupabaseTrazabilidadRepositorio },
    { provide: Reloj, useClass: RelojSistema },
    { provide: ServiciosRepositorio, useClass: SupabaseServiciosRepositorio },
    // Reutilizados de HU03 sin modificar su módulo (design.md DD-3).
    ListarVehiculosUseCase,
    {
      provide: VehiculosRepositorio,
      useClass: SupabaseVehiculosRepositorio,
    },
    // HU08: motor de asignación de conductores (Redis + Supabase Realtime broadcast).
    RedisService,
    AsignacionService,
    { provide: AsignacionBroadcastGateway, useClass: SupabaseAsignacionBroadcastGateway },
    AsignacionCron,
  ],
  exports: [CrearServicioUseCase, CrearServicioConPagoUseCase, FinalizarServicioConformeUseCase],
})
export class ServiciosModule {}
