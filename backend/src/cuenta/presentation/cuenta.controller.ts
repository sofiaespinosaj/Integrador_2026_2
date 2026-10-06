import { Controller, Delete, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { PermitePoliticasPendientes } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { EliminarCuentaUseCase, type ResultadoEliminacion } from '../application/eliminar-cuenta.use-case.js';
import { PermiteCuenta } from './decorators/permite-cuenta.decorator.js';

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
  constructor(private readonly eliminarCuenta: EliminarCuentaUseCase) {}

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
  @SkipThrottle({ registro: true, didit_session: true })
  @Throttle({ login: { limit: () => limiteEliminar() } })
  eliminar(@CurrentUser() user: AuthUser): Promise<ResultadoEliminacion> {
    return this.eliminarCuenta.ejecutar(user, 'app');
  }
}
