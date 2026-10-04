import { Controller, Get, Req } from '@nestjs/common';
import { GetCatalogoUseCase } from '../application/get-catalogo.use-case.js';
import { ListarVehiculosSeleccionablesUseCase } from '../application/listar-vehiculos-seleccionables.use-case.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

// Solo los clientes eligen tipo de lavado y vehículo. Ninguna ruta recibe cuerpo: el precio
// nunca viene del cliente (HU05, RF-15).
@Controller('servicios')
@Roles('cliente')
export class ServiciosController {
  constructor(
    private readonly getCatalogoUseCase: GetCatalogoUseCase,
    private readonly listarVehiculosUseCase: ListarVehiculosSeleccionablesUseCase,
  ) {}

  @Get('catalogo')
  async getCatalogo(@Req() req: RequestAutenticada) {
    return this.getCatalogoUseCase.execute(req.accessToken);
  }

  @Get('vehiculos')
  async getVehiculos(@CurrentUser() user: AuthUser) {
    return this.listarVehiculosUseCase.execute(user.id);
  }
}
