import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res, UseFilters } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import type { Actor } from '../application/acceso.js';
import { AgregarHallazgoManualUseCase } from '../application/agregar-hallazgo-manual.use-case.js';
import { AjustarReporteUseCase } from '../application/ajustar-reporte.use-case.js';
import { AuditarHallazgoUseCase } from '../application/auditar-hallazgo.use-case.js';
import { CrearReporteUseCase } from '../application/crear-reporte.use-case.js';
import { EnviarReporteUseCase } from '../application/enviar-reporte.use-case.js';
import { MarcarVistoUseCase } from '../application/marcar-visto.use-case.js';
import { ObtenerReporteUseCase } from '../application/obtener-reporte.use-case.js';
import { ObtenerUrlFotoReporteUseCase } from '../application/obtener-url-foto-reporte.use-case.js';
import { ResponderReporteUseCase } from '../application/responder-reporte.use-case.js';
import { LimitadorReportes } from '../infrastructure/limitador-reportes.js';
import { AgregarHallazgoDto } from './dto/agregar-hallazgo.dto.js';
import { AuditarHallazgoDto } from './dto/auditar-hallazgo.dto.js';
import { ResponderReporteDto } from './dto/responder-reporte.dto.js';
import { FiltroErroresReporte } from './filtro-errores-reporte.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// El actor sale SIEMPRE del token. Una cuenta sin rol llega con rol vacío y ningún caso de uso la deja pasar.
const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });

// Los tres roles entran a cada ruta: es el CASO DE USO quien aplica la tabla de acceso (ajeno → 404 primero, rol equivocado → 403, estado
// equivocado → 409). Si la ruta filtrara por rol, un cliente ajeno recibiría 403 en vez de 404 y se sabría que el servicio existe.
const TODOS = ['conductor', 'cliente', 'admin'] as const;

// HU15 — Reporte de estado inicial. `:id` es el servicio. Rigen TODOS los guards globales (sesión, estado de la cuenta, rol, políticas): ninguna
// ruta usa un decorador que se salte alguno, salvo @PermitePoliticasPendientes: una vez iniciado el reporte, el conductor y el cliente deben poder
// seguir (auditar, enviar, responder, ver las fotos) para no dejar el vehículo del cliente a mitad de proceso. El EstadoCuentaGuard sigue aplicando.
// Todo manejador pasa por el límite por usuario ANTES de ejecutar nada. El reporte sale solo por la vista recortada según el rol (nunca la banda
// ni la confianza al cliente) y las fotos, solo por URL firmada de vida corta.
@Controller('servicios/:id/reporte-inicial')
@PermitePoliticasPendientes()
@UseFilters(FiltroErroresReporte)
export class ReportesInicialController {
  constructor(
    private readonly crearReporte: CrearReporteUseCase,
    private readonly obtenerReporte: ObtenerReporteUseCase,
    private readonly auditarHallazgoUseCase: AuditarHallazgoUseCase,
    private readonly agregarHallazgoUseCase: AgregarHallazgoManualUseCase,
    private readonly enviarReporte: EnviarReporteUseCase,
    private readonly ajustarReporte: AjustarReporteUseCase,
    private readonly responderReporte: ResponderReporteUseCase,
    private readonly marcarVisto: MarcarVistoUseCase,
    private readonly obtenerUrlFoto: ObtenerUrlFotoReporteUseCase,
    private readonly limitador: LimitadorReportes,
  ) {}

  // Crea o retoma (idempotente) el reporte de un servicio con la inspección cerrada. 201 si nació ahora, 200 si ya existía.
  @Post()
  @Roles(...TODOS)
  async crear(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Res({ passthrough: true }) res: Response) {
    this.limitador.exigir(user.id, 'escritura');
    const { creado } = await this.crearReporte.execute(actorDe(user), id);
    const vista = await this.obtenerReporte.execute(actorDe(user), id);
    res.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
    return vista;
  }

  @Get()
  @Roles(...TODOS)
  obtener(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'lectura');
    return this.obtenerReporte.execute(actorDe(user), id);
  }

  @Post('hallazgos')
  @Roles(...TODOS)
  agregarHallazgo(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() cuerpo: AgregarHallazgoDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.agregarHallazgoUseCase.execute(actorDe(user), id, cuerpo);
  }

  @Patch('hallazgos/:hallazgoId')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  auditarHallazgo(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Param('hallazgoId', idValido) hallazgoId: string,
    @Body() cuerpo: AuditarHallazgoDto,
  ) {
    this.limitador.exigir(user.id, 'escritura');
    return this.auditarHallazgoUseCase.execute(actorDe(user), id, hallazgoId, cuerpo);
  }

  @Post('enviar')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  enviar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'escritura');
    return this.enviarReporte.execute(actorDe(user), id);
  }

  // Crea la versión siguiente desde una discrepancia. 201 si nació ahora, 200 si ya existía (repetir la llamada es idempotente).
  @Post('ajustar')
  @Roles(...TODOS)
  async ajustar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Res({ passthrough: true }) res: Response) {
    this.limitador.exigir(user.id, 'escritura');
    const resultado = await this.ajustarReporte.execute(actorDe(user), id);
    res.status(resultado.repetida ? HttpStatus.OK : HttpStatus.CREATED);
    return resultado;
  }

  @Post('responder')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  responder(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() cuerpo: ResponderReporteDto) {
    this.limitador.exigir(user.id, 'escritura');
    return this.responderReporte.execute(actorDe(user), id, cuerpo);
  }

  @Post('visto')
  @Roles(...TODOS)
  @HttpCode(HttpStatus.OK)
  visto(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    this.limitador.exigir(user.id, 'escritura');
    return this.marcarVisto.execute(actorDe(user), id);
  }

  // URL firmada de 180 s. La respuesta no se guarda ni se registra.
  @Get('fotos/:fotoId/url')
  @Roles(...TODOS)
  url(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    this.limitador.exigir(user.id, 'fotos');
    return this.obtenerUrlFoto.execute(actorDe(user), id, fotoId);
  }
}
