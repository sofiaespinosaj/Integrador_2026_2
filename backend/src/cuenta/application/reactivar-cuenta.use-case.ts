import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import {
  CODIGO_REACEPTACION_PENDIENTE,
  CODIGO_REACTIVACION_INCOMPLETA,
  MENSAJES,
} from '../domain/codigos.js';
import { CuentaRepository } from './cuenta.repository.js';
import { MSG_NO_DESACTIVADA } from './reaceptar-biometria.use-case.js';

// Reactivar una cuenta desactivada (HU33, RF-74): exige la nueva aceptación Y una verificación de identidad POSTERIOR a ella.
// La comprobación es de la función SQL reactivar_cuenta (una transacción).
@Injectable()
export class ReactivarCuentaUseCase {
  constructor(private readonly repo: CuentaRepository) {}

  async ejecutar(user: AuthUser): Promise<{ estado: 'activa' }> {
    if (user.role !== 'cliente' && user.role !== 'conductor') {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
    const resultado = await this.repo.reactivarCuenta(user.id);
    if (resultado.tipo === 'ok') return { estado: 'activa' };

    switch (resultado.codigo) {
      case 'REACEPTACION_BIOMETRICA_PENDIENTE':
        throw new ForbiddenException({ message: MENSAJES.REACEPTACION_BIOMETRICA_PENDIENTE, code: CODIGO_REACEPTACION_PENDIENTE });
      case 'VERIFICACION_PENDIENTE':
        throw new ConflictException({ message: MENSAJES.REACTIVACION_INCOMPLETA, code: CODIGO_REACTIVACION_INCOMPLETA });
      case 'NO_DESACTIVADA':
        throw new ConflictException(MSG_NO_DESACTIVADA);
    }
  }
}
