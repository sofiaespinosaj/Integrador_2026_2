import { Controller, Get } from '@nestjs/common';
import { AuthService } from '../application/auth.service.js';
import type { AuthUser, UsuarioSesion } from '../domain/auth-user.js';
import { CurrentUser } from './decorators/current-user.decorator.js';

@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  // Cualquier usuario autenticado con rol (RF-22). Con documentos pendientes responde 403 (PoliticasGuard).
  @Get()
  me(@CurrentUser() user: AuthUser): Promise<UsuarioSesion> {
    return this.auth.usuarioDeSesion(user);
  }
}
