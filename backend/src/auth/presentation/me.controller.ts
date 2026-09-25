import { Controller, Get } from '@nestjs/common';
import type { AuthUser } from '../domain/auth-user.js';
import { CurrentUser } from './decorators/current-user.decorator.js';

@Controller('me')
export class MeController {
  // Cualquier usuario autenticado con rol (RF-22).
  @Get()
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
