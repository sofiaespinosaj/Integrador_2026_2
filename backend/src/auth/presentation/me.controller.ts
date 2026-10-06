import { Controller, Get, Req } from '@nestjs/common';
import { PermiteCuenta } from '../../cuenta/presentation/decorators/permite-cuenta.decorator.js';
import { AuthService } from '../application/auth.service.js';
import type { AuthUser, UsuarioSesion } from '../domain/auth-user.js';
import { CurrentUser, type RequestAutenticada } from './decorators/current-user.decorator.js';

@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  // Cualquier usuario autenticado con rol (RF-22). Con documentos pendientes responde 403 (PoliticasGuard).
  // Una cuenta desactivada o a medias de eliminarse también la consulta: así la app sabe qué pantalla mostrar (HU33).
  @Get()
  @PermiteCuenta('desactivada', 'eliminando')
  me(@CurrentUser() user: AuthUser, @Req() req: RequestAutenticada): Promise<UsuarioSesion> {
    const estado = req.estadoCuenta;
    return this.auth.usuarioDeSesion(user, estado && estado !== 'eliminada' ? estado : undefined);
  }
}
