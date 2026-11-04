import { Controller, Delete, Get, HttpCode, HttpStatus, Put, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { CambiarMiFotoUseCase } from '../application/cambiar-mi-foto.use-case.js';
import { ObtenerMiFotoUseCase } from '../application/obtener-mi-foto.use-case.js';
import { QuitarMiFotoUseCase } from '../application/quitar-mi-foto.use-case.js';
import { REGLAS_FOTO_PERFIL, type ActorFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { FiltroErroresFotoPerfil } from './filtro-errores-foto-perfil.js';

// El actor sale SIEMPRE del token; nunca hay un id de usuario en la URL ni en el cuerpo. Una cuenta sin rol llega con rol vacío.
const actorDe = (user: AuthUser): ActorFotoPerfil => ({ userId: user.id, rol: user.role ?? '' });

// HU44 · RF-01, RF-02, RF-13 — La foto de perfil de QUIEN HACE LA PETICIÓN. Rigen todos los guards globales (sesión, estado de la
// cuenta, rol, políticas): ninguna ruta usa un decorador que se salte alguno. Solo cliente y conductor.
@Controller('perfil/foto')
@UseFilters(FiltroErroresFotoPerfil)
export class FotoPerfilController {
  constructor(
    private readonly obtenerMiFoto: ObtenerMiFotoUseCase,
    private readonly cambiarMiFoto: CambiarMiFotoUseCase,
    private readonly quitarMiFoto: QuitarMiFotoUseCase,
  ) {}

  @Get()
  @Roles('cliente', 'conductor')
  obtener(@CurrentUser() user: AuthUser) {
    return this.obtenerMiFoto.execute(actorDe(user));
  }

  // multipart/form-data con un solo campo `file` (JPEG). Sin otros campos: lo que no sea el archivo se rechaza.
  @Put()
  @Roles('cliente', 'conductor')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: REGLAS_FOTO_PERFIL.maxBytes, files: 1, fields: 0, parts: 2 } }))
  cambiar(@CurrentUser() user: AuthUser, @UploadedFile() archivo: Express.Multer.File | undefined) {
    return this.cambiarMiFoto.execute(actorDe(user), archivo?.buffer);
  }

  // Idempotente: sin foto también responde 200.
  @Delete()
  @Roles('cliente', 'conductor')
  @HttpCode(HttpStatus.OK)
  quitar(@CurrentUser() user: AuthUser) {
    return this.quitarMiFoto.execute(actorDe(user));
  }
}
