import { Controller, Get } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { ListarNotificacionesNoLeidasUseCase } from '../application/listar-notificaciones-no-leidas.use-case.js';

@Controller('notificaciones')
@Roles('cliente', 'conductor')
export class NotificacionesChatController {
  constructor(
    private readonly listarNoLeidas: ListarNotificacionesNoLeidasUseCase,
  ) {}

  @Get()
  obtenerNoLeidas(@CurrentUser() user: AuthUser) {
    return this.listarNoLeidas.execute(user.id, user.role ?? '');
  }
}
