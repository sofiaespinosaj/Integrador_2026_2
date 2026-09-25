import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from '../application/auth.service.js';
import type { Sesion } from '../domain/auth-user.js';
import { Public } from './decorators/public.decorator.js';
import { RegisterDto } from './dto/register.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // 10 registros por hora por IP (RNF-05).
  @Post('register')
  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true })
  register(@Body() dto: RegisterDto): Promise<Sesion> {
    return this.auth.register(dto.email, dto.password, dto.rol);
  }
}
