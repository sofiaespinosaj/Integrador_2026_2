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
} from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { CancelarServicioUseCase } from '../application/cancelar-servicio.use-case.js';
import { CotizarCancelacionUseCase } from '../application/cotizar-cancelacion.use-case.js';
import { CancelarServicioDto } from './dto/cancelar-servicio.dto.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU29 — Cotizar y cancelar un servicio. Controlador APARTE de ServiciosController: estas dos rutas son las únicas de
// servicios con @PermitePoliticasPendientes (un cliente con un documento por re-aceptar debe poder cotizar y cancelar lo
// suyo; decisión de la HU29 que revierte la de la HU06). El resto de guards globales SÍ aplica: sesión, EstadoCuentaGuard
// (HU33, falla cerrado) y rol. No usa @RequiereAceptacion: la política de servicio solo se exige al CREAR. Solo clientes.
@Controller('servicios')
@Roles('cliente')
@PermitePoliticasPendientes()
export class CancelacionServicioController {
  constructor(
    private readonly cotizarUseCase: CotizarCancelacionUseCase,
    private readonly cancelarUseCase: CancelarServicioUseCase,
  ) {}

  // Solo lectura: lo que pasaría si el cliente cancelara AHORA (tiempo restante y costo), con la hora de la base.
  @Get(':id/cancelacion')
  cotizar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.cotizarUseCase.execute(user.id, id);
  }

  // 200 (no 201): no crea nada, y repetirla sobre un servicio ya cancelado devuelve lo guardado. El cuerpo es OPCIONAL:
  // `{ cotizacion: { aplicaCobro, monto } }` es lo que el cliente vio; sin él solo se cancela si no hay cobro.
  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  cancelar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() dto: CancelarServicioDto) {
    return this.cancelarUseCase.execute(user.id, id, dto?.cotizacion ?? null);
  }
}
