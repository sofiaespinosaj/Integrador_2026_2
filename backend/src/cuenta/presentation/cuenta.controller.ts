import { Body, Controller, Delete, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { EliminarCuentaUseCase, type ResultadoEliminacion } from '../application/eliminar-cuenta.use-case.js';
import { ReaceptarBiometriaUseCase } from '../application/reaceptar-biometria.use-case.js';
import { ReactivarCuentaUseCase } from '../application/reactivar-cuenta.use-case.js';
import { RevocarBiometriaUseCase, type ResultadoRevocacion } from '../application/revocar-biometria.use-case.js';
import { PermiteCuenta } from './decorators/permite-cuenta.decorator.js';
import { ReaceptarBiometriaDto } from './dto/reaceptar-biometria.dto.js';

const LIMITE_POR_OMISION = 5;

// Intentos de DELETE /cuenta: 5 cada 15 minutos por IP (el límite `login`, con su propio contador para esta ruta).
// CUENTA_ELIMINAR_LIMITE solo sirve para subirlo en un backend de PRUEBA (test:hu33 hace más de 5 llamadas desde la misma
// IP); en producción no se define. Se lee en cada petición porque el .env se carga después de importar este archivo.
export function limiteEliminar(env: Record<string, string | undefined> = process.env): number {
  const valor = Number(env.CUENTA_ELIMINAR_LIMITE);
  return Number.isInteger(valor) && valor >= 1 ? valor : LIMITE_POR_OMISION;
}

@Controller('cuenta')
export class CuentaController {
  constructor(
    private readonly eliminarCuenta: EliminarCuentaUseCase,
    private readonly revocarBiometria: RevocarBiometriaUseCase,
    private readonly reaceptarBiometria: ReaceptarBiometriaUseCase,
    private readonly reactivarCuenta: ReactivarCuentaUseCase,
  ) { }

  // Elimina la cuenta de quien llama. SIN parámetros ni cuerpo: el id sale solo del token (RF-51), así que no hay forma
  // de apuntar a otra cuenta. Sirve también para reintentar una eliminación que quedó a medias (RF-33).
  // Sin rol (RF-06) y con políticas pendientes también puede eliminar; el administrador lo rechaza el caso de uso.
  // Límite de intentos: el límite `login` (5 cada 15 minutos por IP) con su propio contador para esta ruta.
  @Delete()
  @HttpCode(HttpStatus.OK)
  @AllowWithoutRole()
  @PermitePoliticasPendientes()
  @PermiteCuenta('desactivada', 'eliminando')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, chat_envio: true, tracking_servicio: true, pqrs_radicar: true, pagos_iniciar: true, pagos_consulta: true, devoluciones_radicar: true, admin_mutaciones: true })
  @Throttle({ login: { limit: () => limiteEliminar() } })
  eliminar(@CurrentUser() user: AuthUser): Promise<ResultadoEliminacion> {
    return this.eliminarCuenta.ejecutar(user, 'app');
  }

  // Revocar la autorización biométrica: borra los biométricos y DESACTIVA la cuenta (no la elimina). Mismo criterio de
  // bloqueos que la eliminación, salvo que la PQRS abierta tampoco bloquea. Solo cuentas activas (RF-70 a RF-76).
  @Post('biometria/revocar')
  @HttpCode(HttpStatus.OK)
  @Roles('cliente', 'conductor')
  revocar(@CurrentUser() user: AuthUser): Promise<ResultadoRevocacion> {
    return this.revocarBiometria.ejecutar(user);
  }

  // Nueva aceptación de la autorización biométrica de una cuenta desactivada: queda registrada con fecha y versión (RF-74).
  @Post('biometria/reaceptar')
  @HttpCode(HttpStatus.OK)
  @Roles('cliente', 'conductor')
  @PermiteCuenta('desactivada')
  reaceptar(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() { version }: ReaceptarBiometriaDto,
  ): Promise<{ ok: true }> {
    return this.reaceptarBiometria.ejecutar(user, req.accessToken, version);
  }

  // Reactivar: exige la nueva aceptación y una verificación de identidad posterior a ella.
  @Post('reactivar')
  @HttpCode(HttpStatus.OK)
  @Roles('cliente', 'conductor')
  @PermiteCuenta('desactivada')
  reactivar(@CurrentUser() user: AuthUser): Promise<{ estado: 'activa' }> {
    return this.reactivarCuenta.ejecutar(user);
  }
}
