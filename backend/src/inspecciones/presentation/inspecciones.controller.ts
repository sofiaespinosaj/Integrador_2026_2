import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { AbrirInspeccionUseCase } from '../application/abrir-inspeccion.use-case.js';
import type { Actor } from '../application/acceso.js';
import { CerrarInspeccionUseCase } from '../application/cerrar-inspeccion.use-case.js';
import { ConfirmarTomaUseCase } from '../application/confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from '../application/descartar-toma.use-case.js';
import { ObtenerInspeccionUseCase } from '../application/obtener-inspeccion.use-case.js';
import { ObtenerUrlFotoUseCase } from '../application/obtener-url-foto.use-case.js';
import { SubirTomaUseCase } from '../application/subir-toma.use-case.js';
import { LIMITES_ARCHIVO } from '../domain/umbrales-calidad.js';
import { ConfirmarTomaDto } from './dto/confirmar-toma.dto.js';
import { SubirTomaDto } from './dto/subir-toma.dto.js';
import { FiltroErroresInspeccion } from './filtro-errores-inspeccion.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// El actor sale SIEMPRE del token. Una cuenta sin rol llega con rol vacío y ningún caso de uso la deja pasar.
const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });

// HU13 — Inspección fotográfica guiada. `:id` es el servicio. Rigen TODOS los guards globales (sesión, estado de la cuenta, rol,
// políticas): ninguna ruta usa un decorador que se salte alguno, salvo @PermitePoliticasPendientes (ver abajo).
//
// @PermitePoliticasPendientes en TODAS las rutas: el INICIO de la inspección (la transición a `inspeccion_inicial`) es el endpoint de
// la HU09 y sigue las reglas globales —con políticas pendientes no se puede iniciar—. Pero una vez iniciada, el conductor debe poder
// seguir (ver el avance, abrir/retomar, fotografiar, confirmar, cerrar, ver una foto) para no dejar el vehículo de un cliente a
// mitad de proceso. El EstadoCuentaGuard sigue aplicando.
//
// Escritura: solo el conductor asignado. Lectura: el conductor asignado y el administrador. El cliente no ve nada (403).
@Controller('servicios/:id/inspeccion')
@PermitePoliticasPendientes()
@UseFilters(FiltroErroresInspeccion)
export class InspeccionesController {
  constructor(
    private readonly abrirInspeccion: AbrirInspeccionUseCase,
    private readonly obtenerInspeccion: ObtenerInspeccionUseCase,
    private readonly subirToma: SubirTomaUseCase,
    private readonly confirmarToma: ConfirmarTomaUseCase,
    private readonly descartarToma: DescartarTomaUseCase,
    private readonly cerrarInspeccion: CerrarInspeccionUseCase,
    private readonly obtenerUrlFoto: ObtenerUrlFotoUseCase,
  ) {}

  // Abre o retoma (idempotente) y devuelve el avance.
  @Post()
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  abrir(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.abrirInspeccion.execute(actorDe(user), id);
  }

  @Get()
  @Roles('conductor', 'admin')
  obtener(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.obtenerInspeccion.execute(actorDe(user), id);
  }

  // multipart/form-data: `file` (JPEG), `angulo`, `claveToma`. 201 toma nueva; 200 el reintento de una ya guardada.
  @Post('fotos')
  @Roles('conductor')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LIMITES_ARCHIVO.maxBytes, files: 1, fields: 4, parts: 6 } }))
  async subir(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() cuerpo: SubirTomaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { foto, nueva } = await this.subirToma.execute({
      actor: actorDe(user),
      servicioId: id,
      archivo: archivo?.buffer,
      angulo: cuerpo?.angulo ?? '',
      claveToma: cuerpo?.claveToma ?? '',
    });
    res.status(nueva ? HttpStatus.CREATED : HttpStatus.OK);
    return { foto };
  }

  @Post('fotos/:fotoId/confirmar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  confirmar(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Param('fotoId', idValido) fotoId: string,
    @Body() cuerpo: ConfirmarTomaDto,
  ) {
    return this.confirmarToma.execute(actorDe(user), id, fotoId, cuerpo?.aceptoAdvertencias === true);
  }

  @Post('fotos/:fotoId/descartar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  descartar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    return this.descartarToma.execute(actorDe(user), id, fotoId);
  }

  @Post('cerrar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  cerrar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.cerrarInspeccion.execute(actorDe(user), id);
  }

  // URL firmada de 180 s. La respuesta no se guarda ni se registra.
  @Get('fotos/:fotoId/url')
  @Roles('conductor', 'admin')
  url(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    return this.obtenerUrlFoto.execute(actorDe(user), id, fotoId);
  }
}
