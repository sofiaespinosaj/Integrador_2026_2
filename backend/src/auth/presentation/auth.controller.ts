import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from '../application/auth.service.js';
import type { Sesion } from '../domain/auth-user.js';
import { Public } from './decorators/public.decorator.js';
import { LoginDto } from './dto/login.dto.js';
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

  // 5 intentos cada 15 minutos por IP; al exceder, 429 sin llamar a Supabase (RF-12).
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ registro: true })
  login(@Body() dto: LoginDto): Promise<Sesion> {
    return this.auth.login(dto.email, dto.password);
  }
}
