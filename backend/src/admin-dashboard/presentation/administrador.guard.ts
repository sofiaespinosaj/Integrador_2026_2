import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { AdminDashboardService } from '../application/admin-dashboard.service.js';

// HU26: acceso solo para administradores. Pasa si el usuario está en la tabla `administradores` (fuente de verdad) o si su
// `app_metadata.role` ya es admin (lo escribe solo el backend; el usuario no puede editarlo). FALLA CERRADO: si no se puede
// consultar la tabla, responde 503 y no deja pasar a nadie por esa vía.
@Injectable()
export class AdministradorGuard implements CanActivate {
  private readonly logger = new Logger(AdministradorGuard.name);

  constructor(private readonly servicio: AdminDashboardService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<RequestAutenticada>();
    if (user.role === 'admin') return true;
    try {
      if (await this.servicio.esAdministrador(user.id)) return true;
    } catch (error) {
      this.logger.error(`No se pudo comprobar administradores: ${error instanceof Error ? error.message.slice(0, 120) : 'error'}`);
      throw new ServiceUnavailableException('No se pudo verificar tu acceso. Intenta de nuevo');
    }
    throw new ForbiddenException('No tienes permiso para esta acción');
  }
}
