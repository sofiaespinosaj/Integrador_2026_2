import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res, UseFilters } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import type { Actor } from '../application/acceso.js';
import {
  AgregarDiferenciaUseCase,
  AuditarDiferenciaUseCase,
  ConfirmarReporteUseCase,
  CrearReporteUseCase,
  MarcarAnguloUseCase,
  MarcarSinDiferenciasUseCase,
  ObtenerReporteUseCase,
  ObtenerUrlFotoUseCase,
} from '../application/casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from '../application/casos-de-uso-validacion.js';
import { ObtenerEstadoReporteUseCase } from '../application/senal-cobro.js';
import { LimitadorComparativos } from '../infrastructure/limitador-comparativos.js';
import { AgregarDiferenciaDto } from './dto/agregar-diferencia.dto.js';
import { AuditarDiferenciaDto } from './dto/auditar-diferencia.dto.js';
import { MarcarAnguloDto } from './dto/marcar-angulo.dto.js';
import { ResolverDesacuerdoDto } from './dto/resolver-desacuerdo.dto.js';
import { ResponderReporteDto } from './dto/responder-reporte.dto.js';
import { FiltroErroresComparativo } from './filtro-errores-comparativo.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// El actor sale SIEMPRE del token. Una cuenta sin rol llega con rol vacío y ningún caso de uso la deja pasar.
const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });

// Los tres roles entran a cada ruta: es el CASO DE USO quien aplica la tabla de acceso (ajeno → 404 primero, rol equivocado → 403, estado equivocado → 409).
// Si la ruta filtrara por rol, un cliente ajeno recibiría 403 en vez de 404 y se sabría que el servicio existe.
const TODOS = ['conductor', 'cliente', 'admin'] as const;

// HU19 — Reporte comparativo. `:id` es el servicio. Rigen TODOS los guards globales (sesión, estado de la cuenta, rol, políticas): ninguna ruta usa un decorador
// que se salte alguno, salvo @PermitePoliticasPendientes: una vez iniciado el proceso, el conductor y el cliente deben poder terminarlo para no dejar el vehículo a
// medias. El EstadoCuentaGuard sigue aplicando. Todo manejador pasa por el límite por usuario ANTES de ejecutar nada. El reporte sale solo por la vista recortada
// según el rol (nunca la confianza ni los borradores al cliente) y las fotos, solo por URL firmada de vida corta. La lectura (GET) NUNCA crea el reporte.
@Controller('servicios/:id/reporte-comparativo')
@PermitePoliticasPendientes()
@UseFilters(FiltroErroresComparativo)
export class ReportesComparativoController {
  constructor(
    private readonly crearReporte: CrearReporteUseCase,
    private readonly obtenerReporte: ObtenerReporteUseCase,
    private readonly auditarDiferencia: AuditarDiferenciaUseCase,
    private readonly agregarDiferencia: AgregarDiferenciaUseCase,
    private readonly marcarAngulo: MarcarAnguloUseCase,
    private readonly marcarSinDiferencias: MarcarSinDiferenciasUseCase,
    private readonly confirmarReporte: ConfirmarReporteUseCase,
    private readonly obtenerUrlFoto: ObtenerUrlFotoUseCase,
    private readonly responderReporte: ResponderReporteUseCase,
    private readonly resolverDesacuerdo: ResolverDesacuerdoUseCase,
    private readonly obtenerEstado: ObtenerEstadoReporteUseCase,
    private readonly limitador: LimitadorComparativos,
  ) {}

  // Crea o retoma (idempotente) el reporte del servicio. 201 si nació ahora, 200 si ya existía. Solo el conductor asignado.
  @Post()
  @Roles(...TODOS)
  async crear(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Res({ passthrough: true }) res: Response) {
    this.limitador.exigir(user.id, 'escritura');
    const actor = actorDe(user);
    const { creado } = await this.crearReporte.execute(actor, id);
    const vista = await this.obtenerReporte.execute(actor, id);
    res.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
    return vista;
  }

  @Get()
  @Roles(...TODOS)
  obtener(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'lectura');
    return this.obtenerReporte.execute(actorDe(user), id);
  }

  // Lo justo para pintar pantallas y para el contrato con HU21: { estado, cobroHabilitado, entregadoPorBypass, validadoAt }. Sin datos del reporte; nunca lo crea.
  @Get('estado')
  @Roles(...TODOS)
  estado(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'lectura');
    return this.obtenerEstado.execute(actorDe(user), id);
  }

  @Patch('diferencias/:diferenciaId')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  auditar(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Param('diferenciaId', idValido) diferenciaId: string,
    @Body() cuerpo: AuditarDiferenciaDto,
  ) {
    this.limitador.exigir(user.id, 'escritura');
    return this.auditarDiferencia.execute(actorDe(user), id, diferenciaId, cuerpo);
  }

  @Post('diferencias')
  @Roles(...TODOS)
  agregar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() cuerpo: AgregarDiferenciaDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.agregarDiferencia.execute(actorDe(user), id, cuerpo);
  }

  // La ruta fija va ANTES de la que lleva el ángulo como parámetro.
  @Post('angulos/confirmar-sin-diferencias')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  confirmarSinDiferencias(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'escritura');
    return this.marcarSinDiferencias.execute(actorDe(user), id);
  }

  @Patch('angulos/:angulo')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  marcar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('angulo') angulo: string, @Body() cuerpo: MarcarAnguloDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.marcarAngulo.execute(actorDe(user), id, angulo, cuerpo.marca);
  }

  @Post('confirmar')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  confirmar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'escritura');
    return this.confirmarReporte.execute(actorDe(user), id);
  }

  // El CLIENTE dueño valida el reporte (con o sin observaciones) o registra su desacuerdo. Una sola respuesta: repetir la misma es idempotente; otra, 409.
  @Post('responder')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  responder(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() cuerpo: ResponderReporteDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.responderReporte.execute(actorDe(user), id, cuerpo);
  }

  // El ADMINISTRADOR resuelve un desacuerdo con un motivo de 10 a 500 caracteres (sin pantalla: va por API).
  @Post('resolver')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  resolver(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() cuerpo: ResolverDesacuerdoDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.resolverDesacuerdo.execute(actorDe(user), id, cuerpo);
  }

  // URL firmada de 180 s. La respuesta no se guarda ni se registra.
  @Get('fotos/:fotoId/url')
  @Roles(...TODOS)
  url(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    this.limitador.exigir(user.id, 'fotos');
    return this.obtenerUrlFoto.execute(actorDe(user), id, fotoId);
  }
}
