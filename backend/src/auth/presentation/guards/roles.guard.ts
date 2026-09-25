import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '../../domain/rol.js';
import { ALLOW_WITHOUT_ROLE_KEY } from '../decorators/allow-without-role.decorator.js';
import type { RequestAutenticada } from '../decorators/current-user.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';

// Corre después de JwtAuthGuard (design.md §4.5).
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const { user } = context.switchToHttp().getRequest<RequestAutenticada>();

    if (user.role === null) {
      if (this.reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_ROLE_KEY, targets)) return true;
      throw new ForbiddenException('Completa tu registro para continuar');
    }

    const roles = this.reflector.getAllAndOverride<Rol[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
    return true;
  }
}
