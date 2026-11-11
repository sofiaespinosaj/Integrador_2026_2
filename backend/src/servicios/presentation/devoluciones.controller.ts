import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CotizarDevolucionUseCase } from '../application/cotizar-devolucion.use-case.js';
import { RadicarDevolucionUseCase } from '../application/radicar-devolucion.use-case.js';
import type {
  CotizacionDevolucion,
  SolicitudDevolucionRespuesta,
} from '../domain/devolucion.js';
import { RadicarDevolucionDto } from './dto/radicar-devolucion.dto.js';

const SIN_OTROS_LIMITES = {
  login: true,
  registro: true,
  didit_session: true,
  simit_consultar: true,
  runt_consultar: true,
  chat_envio: true,
  tracking_servicio: true,
  pqrs_radicar: true,
  pagos_iniciar: true,
  pagos_consulta: true,
  admin_mutaciones: true,
} as const;

@Controller('servicios')
@Roles('cliente')
export class DevolucionesController {
  constructor(
    private readonly cotizarUseCase: CotizarDevolucionUseCase,
    private readonly radicarUseCase: RadicarDevolucionUseCase,
  ) {}

  /**
   * Lista todas las solicitudes de devolución radicadas por el cliente autenticado.
   */
  @Get('mis-devoluciones')
  async listarMisDevoluciones(
    @CurrentUser() user: AuthUser,
  ): Promise<SolicitudDevolucionRespuesta[]> {
    return this.radicarUseCase.listarPorUsuario(user.id);
  }

  /**
   * Cotiza los valores de devolución por cancelación anticipada o tardía.
   */
  @Get(':id/cotizar-devolucion')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle(SIN_OTROS_LIMITES)
  @Throttle({ devoluciones_radicar: { ttl: 60_000, limit: 10 } })
  async cotizarDevolucion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CotizacionDevolucion> {
    return this.cotizarUseCase.execute(user.id, id);
  }

  /**
   * Radica la solicitud de devolución unificada con datos bancarios.
   */
  @Post(':id/radicar-devolucion')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle(SIN_OTROS_LIMITES)
  @Throttle({ devoluciones_radicar: { ttl: 60_000, limit: 10 } })
  @HttpCode(HttpStatus.CREATED)
  async radicarDevolucion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RadicarDevolucionDto,
  ): Promise<SolicitudDevolucionRespuesta> {
    return this.radicarUseCase.execute(user.id, id, dto);
  }

  /**
   * Consulta el estado de la solicitud de devolución radicada para un servicio.
   */
  @Get(':id/devolucion')
  async consultarDevolucion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SolicitudDevolucionRespuesta | null> {
    return this.radicarUseCase.consultar(user.id, id);
  }
}

