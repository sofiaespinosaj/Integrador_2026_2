import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { GetCatalogoUseCase } from '../application/get-catalogo.use-case.js';
import { GetVehiculosUseCase } from '../application/get-vehiculos.use-case.js';
import { SolicitarServicioDto } from './dto/solicitar-servicio.dto.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Controller('servicios')
export class ServiciosController {
  constructor(
    private readonly getCatalogoUseCase: GetCatalogoUseCase,
    private readonly getVehiculosUseCase: GetVehiculosUseCase,
  ) {}

  @Get('catalogo')
  async getCatalogo(@Req() req: RequestAutenticada) {
    return this.getCatalogoUseCase.execute(req.accessToken);
  }

  @Get('vehiculos')
  async getVehiculos(@CurrentUser() user: AuthUser, @Req() req: RequestAutenticada) {
    return this.getVehiculosUseCase.execute(req.accessToken, user.id);
  }

  @Post('solicitar')
  async solicitarServicio(@Body() dto: SolicitarServicioDto) {
    return {
      message: 'Servicio solicitado exitosamente',
      vehiculoId: dto.vehiculoId,
      tipoLavadoId: dto.tipoLavadoId,
    };
  }
}
