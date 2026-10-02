import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { IS_PUBLIC_KEY } from '../../auth/presentation/decorators/public.decorator.js';
import { AceptacionesService } from '../application/aceptaciones.service.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from './decorators/permite-politicas-pendientes.decorator.js';

// Re-aceptación (DD-3, design.md §5.4). Corre después de JwtAuthGuard y RolesGuard.
@Injectable()
export class PoliticasGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly aceptaciones: AceptacionesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    if (this.reflector.getAllAndOverride<boolean>(PERMITE_POLITICAS_PENDIENTES_KEY, targets)) return true;

    const { user } = context.switchToHttp().getRequest<RequestAutenticada>();
    // Sin rol solo llega a rutas con @AllowWithoutRole; aún no tiene documentos del registro.
    if (user.role === null) return true;

    const pendientes = await this.aceptaciones.tiposPendientes(user.id, user.role);
    if (pendientes.length > 0) {
      throw new ForbiddenException('Debes aceptar la nueva versión de nuestras políticas');
    }
    return true;
  }
}
