import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';
import { VerificarPagoUseCase } from '../application/verificar-pago.use-case.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('pagos')
@Roles('cliente', 'admin')
export class PagosController {
  constructor(
    private readonly megapagosClient: MegapagosClient,
    private readonly verificarPagoUseCase: VerificarPagoUseCase,
  ) {}

  /**
   * Catálogo de bancos disponibles en Colombia para pagar con PSE a través de Megapagos.
   */
  @Get('megapagos/bancos')
  async obtenerBancosPSE() {
    return this.megapagosClient.obtenerBancosPSE();
  }

  /**
   * Consulta y sincroniza en tiempo real el estado de pago del servicio.
   */
  @Get('servicio/:id/estado')
  async consultarEstadoPago(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
  ) {
    return this.verificarPagoUseCase.execute(user.id, id);
  }
}
