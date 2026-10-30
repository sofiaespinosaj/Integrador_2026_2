import {
  BadRequestException,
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
import { PqrsService } from '../application/pqrs.service.js';
import { CrearPqrsDto } from './dto/crear-pqrs.dto.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

@Controller('pqrs')
@Roles('cliente', 'conductor', 'lavadero')
export class PqrsController {
  constructor(private readonly pqrsService: PqrsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, chat_envio: true, tracking_servicio: true, pagos_iniciar: true, pagos_consulta: true })
  @Throttle({ pqrs_radicar: { limit: 30, ttl: 60_000 } })
  async radicar(@CurrentUser() user: AuthUser, @Body() dto: CrearPqrsDto) {
    return this.pqrsService.crear(user.id, dto);
  }

  @Get('mis-pqrs')
  async misPqrs(@CurrentUser() user: AuthUser) {
    return this.pqrsService.listarPorUsuario(user.id);
  }

  @Get('servicios-asociables')
  async serviciosAsociables(@CurrentUser() user: AuthUser) {
    return this.pqrsService.listarServiciosAsociables(user.id);
  }

  @Get(':id')
  async obtenerDetalle(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.pqrsService.obtenerPorIdYUsuario(id, user.id);
  }
}
