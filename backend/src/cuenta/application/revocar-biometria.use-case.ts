import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import {
  CODIGO_ELIMINACION_EN_CURSO,
  MENSAJES,
  mensajeBloqueo,
  MSG_SESION_EXPIRADA,
  type CodigoBloqueo,
} from '../domain/codigos.js';
import { borrarSesionesDeSolicitud } from './borrar-sesiones-didit.js';
import { CuentaRepository, type RolCuenta } from './cuenta.repository.js';
import { DiditBorradoGateway } from './didit-borrado.gateway.js';

export interface ResultadoRevocacion {
  estado: 'desactivada';
  // true: Didit aún no confirmó el borrado de alguna sesión; la persona no debe leer «ya se borraron».
  diditPendiente: boolean;
}

// Revocar la autorización biométrica (HU33, RF-70 a RF-76): borra los biométricos y DESACTIVA la cuenta (no la elimina).
// Las comprobaciones y el cambio de base de datos son una sola función SQL; después se pide el borrado en Didit (mejor esfuerzo).
@Injectable()
export class RevocarBiometriaUseCase {
  private readonly logger = new Logger(RevocarBiometriaUseCase.name);

  constructor(
    private readonly repo: CuentaRepository,
    private readonly didit: DiditBorradoGateway,
  ) {}

  async ejecutar(user: AuthUser): Promise<ResultadoRevocacion> {
    // RolesGuard ya garantiza cliente o conductor; el administrador no tiene biométricos que revocar.
    if (user.role !== 'cliente' && user.role !== 'conductor') {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
    const rol: RolCuenta = user.role;
    const resultado = await this.repo.revocarBiometria(user.id, rol, 'app');

    switch (resultado.tipo) {
      case 'bloqueo':
        throw bloqueo(resultado.codigo, rol);
      case 'no_disponible':
        if (resultado.estado === 'eliminada') throw new UnauthorizedException(MSG_SESION_EXPIRADA);
        throw new ConflictException({ message: MENSAJES.ELIMINACION_EN_CURSO, code: CODIGO_ELIMINACION_EN_CURSO });
      case 'ya_desactivada':
        // Repetir la revocación no cambia nada: la cuenta ya está desactivada.
        return { estado: 'desactivada', diditPendiente: false };
      case 'revocada':
        break;
    }

    try {
      await borrarSesionesDeSolicitud(this.repo, this.didit, this.logger, resultado.solicitudId);
      // Si no se puede leer, se asume pendiente: nunca se afirma un borrado que no se confirmó.
      const diditPendiente = await this.repo.diditPendiente(resultado.solicitudId).catch(() => true);
      return { estado: 'desactivada', diditPendiente };
    } catch {
      // La revocación ya quedó hecha en la base; lo único que pudo fallar es leer el estado de Didit.
      this.logger.error(`Revocación hecha, pero no se pudo confirmar el estado de Didit (solicitud ${resultado.solicitudId})`);
      throw new InternalServerErrorException('Ocurrió un error inesperado. Intenta de nuevo');
    }
  }
}

function bloqueo(codigo: CodigoBloqueo, rol: RolCuenta): ConflictException {
  return new ConflictException({ message: mensajeBloqueo(codigo, rol), code: codigo });
}
