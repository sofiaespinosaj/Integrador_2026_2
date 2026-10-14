import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { AceptacionesService } from '../application/aceptaciones.service.js';
import type { TipoAceptable } from '../domain/documento.js';
import { REQUIERE_ACEPTACION_KEY } from './decorators/requiere-aceptacion.decorator.js';

const MENSAJES: Partial<Record<TipoAceptable, string>> = {
  biometria: 'Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad',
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
    throw new ForbiddenException(MENSAJES[tipo] ?? 'Debes aceptar este documento para continuar');
  }
}
