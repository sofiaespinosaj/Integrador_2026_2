import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { IS_PUBLIC_KEY } from '../../auth/presentation/decorators/public.decorator.js';
import { EstadoCuentaRepository } from '../application/estado-cuenta.repository.js';
import {
  CODIGO_CUENTA_DESACTIVADA,
  CODIGO_ELIMINACION_EN_CURSO,
  CODIGO_ESTADO_CUENTA_NO_DISPONIBLE,
  CODIGO_REACEPTACION_PENDIENTE,
  MENSAJES,
  MSG_SESION_EXPIRADA,
} from '../domain/codigos.js';
import type { EstadoCuenta, FilaEstadoCuenta } from '../domain/estado-cuenta.js';
import { EXIGE_REACEPTACION_KEY, PERMITE_CUENTA_KEY } from './decorators/permite-cuenta.decorator.js';

// Segundo guard global (después de JwtAuthGuard): el JWT se valida sin consultar nada, así que sin esto el token de
// una cuenta eliminada o desactivada seguiría sirviendo hasta que venza (design.md §4.2).
// FALLA CERRADO: si no puede leer estado_cuenta, responde 503 y no deja pasar a nadie.
@Injectable()
export class EstadoCuentaGuard implements CanActivate {
  private readonly logger = new Logger(EstadoCuentaGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly estados: EstadoCuentaRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const req = context.switchToHttp().getRequest<RequestAutenticada>();
    let fila: FilaEstadoCuenta | null;
    try {
      fila = await this.estados.estadoDe(req.user.id);
    } catch (error) {
      // Sin el id ni el mensaje completo: el error del repositorio ya trae solo el código.
      this.logger.error(`No se pudo leer el estado de la cuenta: ${error instanceof Error ? error.message.slice(0, 120) : 'error'}`);
      throw new ServiceUnavailableException({
        message: MENSAJES.ESTADO_CUENTA_NO_DISPONIBLE,
        code: CODIGO_ESTADO_CUENTA_NO_DISPONIBLE,
      });
    }

    const estado: EstadoCuenta = fila?.estado ?? 'activa';
    req.estadoCuenta = estado;
    if (estado === 'activa') return true;
    if (estado === 'eliminada') throw new UnauthorizedException(MSG_SESION_EXPIRADA);

    const permitidos = this.reflector.getAllAndOverride<EstadoCuenta[] | undefined>(PERMITE_CUENTA_KEY, targets) ?? [];
    if (!permitidos.includes(estado)) {
      if (estado === 'desactivada') {
        throw new ForbiddenException({ message: MENSAJES.CUENTA_DESACTIVADA, code: CODIGO_CUENTA_DESACTIVADA });
      }
      throw new ConflictException({ message: MENSAJES.ELIMINACION_EN_CURSO, code: CODIGO_ELIMINACION_EN_CURSO });
    }

    // La verificación de identidad de una cuenta desactivada exige antes la nueva aceptación (RF-74).
    const exige = this.reflector.getAllAndOverride<boolean>(EXIGE_REACEPTACION_KEY, targets);
    if (estado === 'desactivada' && exige && !reaceptoDespuesDeRevocar(fila)) {
      throw new ForbiddenException({
        message: MENSAJES.REACEPTACION_BIOMETRICA_PENDIENTE,
        code: CODIGO_REACEPTACION_PENDIENTE,
      });
    }
    return true;
  }
}

function reaceptoDespuesDeRevocar(fila: FilaEstadoCuenta | null): boolean {
  if (!fila?.biometriaReaceptadaAt) return false;
  if (!fila.biometriaRevocadaAt) return true;
  return Date.parse(fila.biometriaReaceptadaAt) >= Date.parse(fila.biometriaRevocadaAt);
}
