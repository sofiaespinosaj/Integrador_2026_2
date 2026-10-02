import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../../domain/auth-user.js';

// Petición después de pasar por JwtAuthGuard.
export interface RequestAutenticada extends Request {
  user: AuthUser;
  accessToken: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<RequestAutenticada>().user,
);
