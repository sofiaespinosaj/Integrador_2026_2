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
import { AbrirInspeccionFinalUseCase } from '../application/abrir-inspeccion-final.use-case.js';
import type { Actor } from '../application/acceso.js';
import { CerrarInspeccionFinalUseCase } from '../application/cerrar-inspeccion-final.use-case.js';
import { ConfirmarTomaUseCase } from '../application/confirmar-toma.use-case.js';
import { DescartarTomaUseCase } from '../application/descartar-toma.use-case.js';
import { ObtenerFotoInicialGuiaUseCase } from '../application/obtener-foto-inicial-guia.use-case.js';
import { ObtenerInspeccionFinalUseCase } from '../application/obtener-inspeccion-final.use-case.js';
import { ObtenerUrlFotoUseCase } from '../application/obtener-url-foto.use-case.js';
import { RegistrarExcepcionUseCase } from '../application/registrar-excepcion.use-case.js';
import { RetirarExcepcionUseCase } from '../application/retirar-excepcion.use-case.js';
import { SubirTomaUseCase } from '../application/subir-toma.use-case.js';
import { LIMITES_ARCHIVO } from '../domain/umbrales-calidad.js';
import { ConfirmarTomaDto } from './dto/confirmar-toma.dto.js';
import { RegistrarExcepcionDto } from './dto/registrar-excepcion.dto.js';
import { SubirTomaDto } from './dto/subir-toma.dto.js';
import { FiltroErroresInspeccion } from './filtro-errores-inspeccion.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// El actor sale SIEMPRE del token. Una cuenta sin rol llega con rol vacío y ningún caso de uso la deja pasar.
const actorDe = (user: AuthUser): Actor => ({ rol: user.role ?? '', userId: user.id });

// HU18 — Inspección FINAL del vehículo. `:id` es el servicio. Rutas propias, separadas de las de la inicial (HU13), que no cambian. Rigen
// TODOS los guards globales (sesión, estado de la cuenta, rol, políticas): ninguna ruta usa un decorador que se salte alguno, salvo
// @PermitePoliticasPendientes (igual que HU13: una inspección ya iniciada no se deja a medias; el EstadoCuentaGuard sigue aplicando).
//
// Escritura: solo el conductor asignado. Lectura: el conductor asignado y el administrador (solo lectura). El CLIENTE no ve nada (403): en
// HU18 la inspección final no es suya (la verá a través de la HU19). La foto inicial de guía es solo del conductor (D7).
@Controller('servicios/:id/inspeccion-final')
@PermitePoliticasPendientes()
@UseFilters(FiltroErroresInspeccion)
export class InspeccionFinalController {
  constructor(
    private readonly abrirInspeccion: AbrirInspeccionFinalUseCase,
    private readonly obtenerInspeccion: ObtenerInspeccionFinalUseCase,
    private readonly subirToma: SubirTomaUseCase,
    private readonly confirmarToma: ConfirmarTomaUseCase,
    private readonly descartarToma: DescartarTomaUseCase,
    private readonly obtenerUrlFoto: ObtenerUrlFotoUseCase,
    private readonly obtenerFotoInicial: ObtenerFotoInicialGuiaUseCase,
    private readonly registrarExcepcionCaso: RegistrarExcepcionUseCase,
    private readonly retirarExcepcionCaso: RetirarExcepcionUseCase,
    private readonly cerrarInspeccion: CerrarInspeccionFinalUseCase,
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
      tipo: 'final',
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
    return this.confirmarToma.execute(actorDe(user), id, fotoId, cuerpo?.aceptoAdvertencias === true, 'final');
  }

  @Post('fotos/:fotoId/descartar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  descartar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    return this.descartarToma.execute(actorDe(user), id, fotoId, 'final');
  }

  // URL firmada de 180 s. La respuesta no se guarda ni se registra.
  @Get('fotos/:fotoId/url')
  @Roles('conductor', 'admin')
  url(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('fotoId', idValido) fotoId: string) {
    return this.obtenerUrlFoto.execute(actorDe(user), id, fotoId, 'final');
  }

  // Foto INICIAL del mismo ángulo como guía de la captura (D7). Solo el conductor. El ángulo lo valida el caso de uso (ANGULO_NO_VALIDO).
  @Get('angulos/:angulo/foto-inicial')
  @Roles('conductor')
  fotoInicial(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('angulo') angulo: string) {
    return this.obtenerFotoInicial.execute(actorDe(user), id, angulo);
  }

  // 201 excepción nueva; 200 si ya estaba registrada con el mismo motivo.
  @Post('excepciones')
  @Roles('conductor')
  async registrarExcepcion(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() cuerpo: RegistrarExcepcionDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { excepcion, nueva } = await this.registrarExcepcionCaso.execute(actorDe(user), id, { angulo: cuerpo?.angulo, motivo: cuerpo?.motivo });
    res.status(nueva ? HttpStatus.CREATED : HttpStatus.OK);
    return { excepcion };
  }

  @Post('excepciones/:excepcionId/retirar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  retirarExcepcion(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Param('excepcionId', idValido) excepcionId: string) {
    return this.retirarExcepcionCaso.execute(actorDe(user), id, excepcionId);
  }

  @Post('cerrar')
  @Roles('conductor')
  @HttpCode(HttpStatus.OK)
  cerrar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.cerrarInspeccion.execute(actorDe(user), id);
  }
}
