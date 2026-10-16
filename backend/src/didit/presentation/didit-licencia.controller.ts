import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import { RequiereAceptacion } from '../../legal/presentation/decorators/requiere-aceptacion.decorator.js';
import { DiditLicenciaService } from '../application/didit-licencia.service.js';
import type { DiditCreateSessionResponse } from '../domain/didit.types.js';
import type { VerifyLicenciaStatusResponse } from '../domain/didit-licencia.types.js';
import { VerifyLicenciaStatusDto } from './dto/verify-licencia.dto.js';
import { CambiarDisponibilidadDto } from './dto/cambiar-disponibilidad.dto.js';
import { RegistrarUbicacionDto } from './dto/registrar-ubicacion.dto.js';

@Controller('didit/licencia')
@RequiereAceptacion('biometria')
export class DiditLicenciaController {
  constructor(private readonly diditLicenciaService: DiditLicenciaService) {}

  /**
   * Genera una sesión de Didit con el workflow específico de licencia de conducción (HU04).
   * Requiere autorización biométrica vigente y validación previa de identidad (HU31).
   * Rate limited: 5 peticiones cada 15 min por IP (RNF-05) y por conductor.
   */
  @Post('session')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true })
  async createSession(@CurrentUser() user: AuthUser): Promise<DiditCreateSessionResponse> {
    return this.diditLicenciaService.iniciarSesionLicencia(user);
  }

  /**
   * Sincroniza y valida la decisión de Didit para la sesión de licencia.
   * Aplica todas las reglas de negocio de la HU04 y persiste en Supabase.
   */
  @Post('verify-status')
  @HttpCode(HttpStatus.OK)
  async verifyStatus(
    @CurrentUser() user: AuthUser,
    @Body() body: VerifyLicenciaStatusDto,
  ): Promise<VerifyLicenciaStatusResponse> {
    return this.diditLicenciaService.procesarResultadoLicencia(user, body.session_id);
  }

  /**
   * Consulta el detalle técnico y categorías de la licencia del conductor autenticado.
   */
  @Get('detalle')
  @HttpCode(HttpStatus.OK)
  async getDetalle(@CurrentUser() user: AuthUser) {
    return this.diditLicenciaService.consultarDetalleLicencia(user);
  }

  /**
   * Dispara la consulta automática SIMIT utilizando el token de sesión del usuario autenticado.
   * Rate limited: Máximo 5 peticiones cada 15 min por IP y por conductor (RNF-05).
   */
  @Post('disparar-simit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, runt_consultar: true })
  async dispararSimit(@CurrentUser() user: AuthUser) {
    return this.diditLicenciaService.dispararSimitConductorAutenticado(user);
  }

  /**
   * Dispara la consulta automática RUNT de Licencia utilizando el token de sesión del usuario autenticado (HU27).
   * Rate limited: Máximo 5 peticiones cada 15 min por IP y por conductor (RNF-05).
   */
  @Post('disparar-runt')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true })
  async dispararRunt(@CurrentUser() user: AuthUser) {
    return this.diditLicenciaService.dispararRuntConductorAutenticado(user);
  }

  /**
   * Actualiza el estado de disponibilidad del conductor autenticado.
   * Valida estrictamente en el servidor que la licencia esté aprobada antes de permitir ponerse en línea.
   */
  @Patch('disponibilidad')
  @HttpCode(HttpStatus.OK)
  async cambiarDisponibilidad(
    @CurrentUser() user: AuthUser,
    @Body() body: CambiarDisponibilidadDto,
  ): Promise<{ success: boolean; estado_disponibilidad: string }> {
    return this.diditLicenciaService.actualizarDisponibilidad(user, body.en_linea);
  }

  /**
   * Consulta el servicio activo asignado al conductor autenticado (HU11).
   */
  @Get('servicio-activo')
  async consultarServicioActivo(@CurrentUser() user: AuthUser) {
    return this.diditLicenciaService.obtenerServicioActivo(user);
  }

  /**
   * Historial de servicios entregados, finalizados o cancelados del conductor autenticado.
   */
  @Get('servicios-historial')
  async consultarHistorial(@CurrentUser() user: AuthUser) {
    return this.diditLicenciaService.obtenerHistorialServicios(user);
  }

  /**
   * Registra telemetría de ubicación GPS del conductor en ubicaciones_conductor (HU11).
   */
  @Post('ubicacion')
  @HttpCode(HttpStatus.OK)
  async registrarUbicacion(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegistrarUbicacionDto,
  ) {
    return this.diditLicenciaService.registrarUbicacion(user, dto);
  }

  /**
   * Webhook asíncrono para notificaciones de finalización enviadas por Didit.
   * Protegido mediante firma criptográfica HMAC-SHA256 y/o token de secreto compartido.
   */
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() payload: any,
    @Headers('x-didit-signature') signature?: string,
    @Headers('x-webhook-secret') secretToken?: string,
  ): Promise<{ received: boolean }> {
    return this.diditLicenciaService.procesarWebhookDidit(payload, signature, secretToken);
  }
}
