import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { DatosBancariosService } from '../application/datos-bancarios.service.js';
import { RegistrarDatosBancariosDto } from './dto/registrar-datos-bancarios.dto.js';
import type { DatosBancariosRespuesta } from '../domain/datos-bancarios.types.js';

@Controller('datos-bancarios')
@Roles('conductor', 'lavadero')
export class DatosBancariosController {
  constructor(private readonly datosBancariosService: DatosBancariosService) {}

  /**
   * Obtiene la información bancaria del usuario autenticado (conductor, lavadero o cliente).
   * Si no está registrada, devuelve registrado=false con datos de perfil precargados.
   */
  @Get('mi-cuenta')
  async obtenerMiCuenta(
    @CurrentUser() user: AuthUser,
  ): Promise<DatosBancariosRespuesta> {
    return this.datosBancariosService.obtenerMiCuenta(user);
  }

  /**
   * Registra o actualiza la información bancaria del usuario autenticado.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async registrar(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegistrarDatosBancariosDto,
  ): Promise<DatosBancariosRespuesta> {
    return this.datosBancariosService.registrarOActualizar(user, dto);
  }

  /**
   * Sube el archivo de certificación bancaria al bucket privado de storage.
   */
  @Post('certificacion')
  @Roles('conductor', 'lavadero')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    }),
  )
  async subirCertificacion(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ success: boolean; path: string }> {
    if (!file) {
      throw new BadRequestException('Debes adjuntar un archivo de certificación bancaria.');
    }
    return this.datosBancariosService.subirCertificacion(user, file);
  }
}
