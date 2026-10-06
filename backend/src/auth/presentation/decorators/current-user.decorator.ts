import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { EstadoCuenta } from '../../../cuenta/domain/estado-cuenta.js';
import type { AuthUser } from '../../domain/auth-user.js';

// Petición después de pasar por JwtAuthGuard.
export interface RequestAutenticada extends Request {
  user: AuthUser;
  accessToken: string;
  // Lo deja EstadoCuentaGuard (HU33); /me lo devuelve sin leer dos veces.
  estadoCuenta?: EstadoCuenta;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<RequestAutenticada>().user,
);
