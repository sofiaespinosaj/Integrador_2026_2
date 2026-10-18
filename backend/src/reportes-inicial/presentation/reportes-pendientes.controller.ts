import { Controller, Get, HttpCode, Param, Post, UseFilters } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import type { Actor } from '../application/acceso.js';
import { ListarAvisosConductorUseCase } from '../application/listar-avisos-conductor.use-case.js';
import { ListarPendientesClienteUseCase } from '../application/listar-pendientes-cliente.use-case.js';
import { ListarNotificacionesUseCase, MarcarNotificacionLeidaUseCase } from '../application/notificaciones.use-cases.js';
import { LimitadorReportes } from '../infrastructure/limitador-reportes.js';
import { FiltroErroresReporte } from './filtro-errores-reporte.js';

const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });
const TODOS = ['conductor', 'cliente', 'admin'] as const;

// HU15 — Las listas que alimentan los avisos de la app (no hay push ni tabla genérica de notificaciones: la app pregunta).
//  · `pendientes` (cliente): los reportes que todavía no respondió → banner y recordatorio de cada 10 minutos con la app abierta;
//  · `avisos` (conductor): las respuestas del cliente que aún no vio → banner del panel;
//  · `notificaciones` (cualquier rol, D13): la bandeja guardada (tabla de la migración E, que la app también escucha en tiempo real) y marcar una leída.
// Cada lista solo sirve al rol que le corresponde: es el caso de uso quien responde 403 a los demás. Sin @Throttle con nombre: límite por usuario.
@Controller('reportes-inicial')
@PermitePoliticasPendientes()
@UseFilters(FiltroErroresReporte)
export class ReportesPendientesController {
  constructor(
    private readonly listarPendientes: ListarPendientesClienteUseCase,
    private readonly listarAvisos: ListarAvisosConductorUseCase,
    private readonly limitador: LimitadorReportes,
    private readonly listarNotificaciones: ListarNotificacionesUseCase,
    private readonly marcarNotificacionLeida: MarcarNotificacionLeidaUseCase,
  ) {}

  @Get('pendientes')
  @Roles(...TODOS)
  pendientes(@CurrentUser() user: AuthUser) {
    this.limitador.exigir(user.id, 'lectura');
    return this.listarPendientes.execute(actorDe(user));
  }

  @Get('avisos')
  @Roles(...TODOS)
  avisos(@CurrentUser() user: AuthUser) {
    this.limitador.exigir(user.id, 'lectura');
    return this.listarAvisos.execute(actorDe(user));
  }

  @Get('notificaciones')
  @Roles(...TODOS)
  notificaciones(@CurrentUser() user: AuthUser) {
    this.limitador.exigir(user.id, 'lectura');
    return this.listarNotificaciones.execute(actorDe(user));
  }

  @Post('notificaciones/:id/leida')
  @HttpCode(204)
  @Roles(...TODOS)
  async leida(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.limitador.exigir(user.id, 'escritura');
    await this.marcarNotificacionLeida.execute(actorDe(user), id);
  }
}
