import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { ExigeReaceptacionBiometrica, PermiteCuenta } from '../../cuenta/presentation/decorators/permite-cuenta.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { RequiereAceptacion } from '../../legal/presentation/decorators/requiere-aceptacion.decorator.js';
import { DiditService } from '../application/didit.service.js';
import type { DiditCreateSessionResponse, VerifyStatusResponse } from '../domain/didit.types.js';
import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyStatusRequestBody {
  @IsString()
  @IsNotEmpty()
  session_id!: string;
}

// Antes de cualquier llamada a Didit, la autorización biométrica vigente (RF-16, DD-5).
@Controller('didit')
@RequiereAceptacion('biometria')
// Una cuenta desactivada puede verificar su identidad, pero solo después de aceptar de nuevo la autorización biométrica
// (HU33, RF-72 y RF-74). Las rutas de licencia (/didit/licencia) NO se permiten.
@PermiteCuenta('desactivada')
@ExigeReaceptacionBiometrica()
export class DiditController {
  constructor(private readonly diditService: DiditService) {}

  /**
   * Genera una nueva sesión de verificación en Didit para el usuario autenticado.
   */
  @Post('session')
  @HttpCode(HttpStatus.OK)
  async createSession(@CurrentUser() user: AuthUser): Promise<DiditCreateSessionResponse> {
    return this.diditService.createSession(user.id);
  }

  /**
   * Consulta el resultado de Didit para una sesión, registra en `verificaciones_rostro`
   * y actualiza/inserta en `clientes` o `conductores`.
   */
  @Post('verify-status')
  @HttpCode(HttpStatus.OK)
  async verifyStatus(
    @CurrentUser() user: AuthUser,
    @Body() body: VerifyStatusRequestBody,
  ): Promise<VerifyStatusResponse> {
    return this.diditService.verifyStatusAndSync(user, body.session_id);
  }
}
