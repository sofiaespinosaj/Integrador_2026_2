import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { AceptacionesService } from '../application/aceptaciones.service.js';
import { CODIGO_POLITICA_SERVICIO_PENDIENTE } from '../domain/codigos.js';
import type { TipoAceptable } from '../domain/documento.js';
import { REQUIERE_ACEPTACION_KEY } from './decorators/requiere-aceptacion.decorator.js';

const MENSAJES: Partial<Record<TipoAceptable, string>> = {
  biometria: 'Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad',
  servicio: 'Debes aceptar la política de servicio y cancelación',
};

// Solo los tipos con código lo llevan en el 403 (HU28: la app lo distingue de otros 403); `biometria` no: su cuerpo no cambia.
const CODIGOS: Partial<Record<TipoAceptable, string>> = {
  servicio: CODIGO_POLITICA_SERVICIO_PENDIENTE,
};

// @RequiereAceptacion(tipo) (design.md §5.4). Global, después de PoliticasGuard; solo actúa en rutas con el decorador.
@Injectable()
export class RequiereAceptacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly aceptaciones: AceptacionesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const tipo = this.reflector.getAllAndOverride<TipoAceptable | undefined>(REQUIERE_ACEPTACION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!tipo) return true;

    const { user } = context.switchToHttp().getRequest<RequestAutenticada>();
    if (await this.aceptaciones.aceptoVigente(user.id, tipo)) return true;
    const message = MENSAJES[tipo] ?? 'Debes aceptar este documento para continuar';
    const code = CODIGOS[tipo];
    throw new ForbiddenException(code ? { message, code } : message);
  }
}
