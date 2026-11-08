import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { AdminDashboardService } from '../application/admin-dashboard.service.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { AdministradorGuard } from './administrador.guard.js';
import {
  ActualizarEstadoClienteDto,
  ActualizarEstadoConductorDto,
  AlertasQueryDto,
  ClientesQueryDto,
  ConductoresQueryDto,
  DevolucionesQueryDto,
  GestionarDevolucionDto,
  PaginaQueryDto,
  RangoQueryDto,
  ServiciosQueryDto,
  VehiculosQueryDto,
} from './dto/consultas.dto.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU26 — Panel de administración.
// Supervisión y verificación manual: permite lectura integral y actualización manual de estados de conductores y clientes.
// Corren todos los guards globales (sesión, estado de la cuenta, rol, políticas); AdministradorGuard exige estar en
// `administradores` o tener el rol admin en el token. @AllowWithoutRole deja pasar a un admin que solo está en la tabla.
@Controller('admin')
@AllowWithoutRole()
@UseGuards(AdministradorGuard)
export class AdminDashboardController {
  constructor(private readonly servicio: AdminDashboardService) {}

  // El panel lo usa para confirmar que quien inició sesión es administrador.
  @Get('dashboard/sesion')
  sesion(@CurrentUser() user: AuthUser) {
    return { id: user.id, email: user.email, administrador: true };
  }

  @Get('dashboard/metricas')
  metricas(@Query() q: RangoQueryDto) {
    return this.servicio.metricas(q.desde, q.hasta);
  }

  @Get('dashboard/alertas')
  async alertas(@Query() q: AlertasQueryDto) {
    const items = await this.servicio.alertas(q.tipo);
    return { items, total: items.length };
  }

  @Get('servicios')
  servicios(@Query() q: ServiciosQueryDto) {
    return this.servicio.listarServicios(q);
  }

  @Get('servicios/:id')
  servicioDetalle(@Param('id', idValido) id: string) {
    return this.servicio.detalleServicio(id);
  }

  @Get('servicios/:id/reportes')
  reportes(@Param('id', idValido) id: string) {
    return this.servicio.reportes(id);
  }

  @Get('servicios/:id/telemetria')
  telemetria(@Param('id', idValido) id: string) {
    return this.servicio.telemetria(id);
  }

  @Get('conductores')
  conductores(@Query() q: ConductoresQueryDto) {
    return this.servicio.listarConductores(q);
  }

  // HUM3: Monitoreo en tiempo real de conductores con estado disponible y última telemetría GPS
  @Get('conductores/en-vivo')
  conductoresEnVivo() {
    return this.servicio.listarConductoresDisponiblesEnVivo();
  }

  @Get('conductores/:id')
  conductorDetalle(@Param('id', idValido) id: string) {
    return this.servicio.detalleConductor(id);
  }

  @Patch('conductores/:id/estado')
  actualizarEstadoConductor(@Param('id', idValido) id: string, @Body() body: ActualizarEstadoConductorDto) {
    return this.servicio.actualizarEstadoConductor(id, body.estado);
  }

  @Get('clientes')
  clientes(@Query() q: ClientesQueryDto) {
    return this.servicio.listarClientes(q);
  }

  @Patch('clientes/:id/estado')
  actualizarEstadoCliente(@Param('id', idValido) id: string, @Body() body: ActualizarEstadoClienteDto) {
    return this.servicio.actualizarEstadoCliente(id, body.verificado);
  }

  @Get('vehiculos')
  vehiculos(@Query() q: VehiculosQueryDto) {
    return this.servicio.listarVehiculos(q);
  }

  @Get('lavaderos')
  lavaderos(@Query() q: PaginaQueryDto) {
    return this.servicio.listarLavaderos(q);
  }

  // HU42 / HU41: Gestión y consulta de solicitudes de devolución de dinero para el administrador
  @Get('devoluciones')
  devoluciones(@Query() q: DevolucionesQueryDto) {
    return this.servicio.listarDevoluciones(q);
  }

  @Get('devoluciones/:id')
  devolucionDetalle(@Param('id', idValido) id: string) {
    return this.servicio.detalleDevolucion(id);
  }

  @Patch('devoluciones/:id/gestionar')
  gestionarDevolucion(
    @Param('id', idValido) id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: GestionarDevolucionDto,
  ) {
    return this.servicio.gestionarDevolucion(id, user.id, body);
  }
}

