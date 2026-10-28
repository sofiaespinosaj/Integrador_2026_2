import { Body, Controller, HttpCode, HttpStatus, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from '../application/auth.service.js';
import type { AuthUser, Sesion, UsuarioSesion } from '../domain/auth-user.js';
import { AllowWithoutRole } from './decorators/allow-without-role.decorator.js';
import { CurrentUser, type RequestAutenticada } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { CompleteRegistrationDto } from './dto/complete-registration.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { PermiteCuenta } from '../../cuenta/presentation/decorators/permite-cuenta.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateTelefonoDto } from './dto/update-telefono.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // 10 registros por hora por IP (RNF-05).
  @Post('register')
  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true })
  register(@Body() dto: RegisterDto): Promise<Sesion> {
    return this.auth.register(dto.email, dto.password, dto.rol, dto.aceptaciones);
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

  // Pública: se llama justo cuando el access token ya no sirve.
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Public()
  refresh(@Body() dto: RefreshDto): Promise<Sesion> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @PermitePoliticasPendientes()
  @PermiteCuenta('desactivada', 'eliminando')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AllowWithoutRole()
  logout(@Req() req: RequestAutenticada): Promise<void> {
    return this.auth.logout(req.accessToken);
  }

  // Única ruta, además de logout, que acepta cuentas sin rol (RF-33).
  @Post('complete-registration')
  @PermitePoliticasPendientes()
  @HttpCode(HttpStatus.OK)
  @AllowWithoutRole()
  completeRegistration(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() dto: CompleteRegistrationDto,
  ): Promise<{ user: UsuarioSesion }> {
    return this.auth.completeRegistration(user, req.accessToken, dto.rol, dto.aceptaciones);
  }

  @Post('profile')
  @HttpCode(HttpStatus.OK)
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<void> {
    return this.auth.updateProfile(user, dto);
  }

  @Patch('profile/telefono')
  @HttpCode(HttpStatus.NO_CONTENT)
  updateTelefono(@CurrentUser() user: AuthUser, @Body() dto: UpdateTelefonoDto): Promise<void> {
    return this.auth.updateTelefono(user, dto.telefono);
  }
}
