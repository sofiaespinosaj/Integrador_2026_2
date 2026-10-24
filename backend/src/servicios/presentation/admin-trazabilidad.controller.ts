import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ObtenerTrazabilidadAdminUseCase } from '../application/obtener-trazabilidad-admin.use-case.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { AdministradorGuard } from '../../admin-dashboard/presentation/administrador.guard.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU09 / HU26 — Trazabilidad para el administrador en el panel.
// Usa @AllowWithoutRole() y AdministradorGuard para permitir el acceso tanto si user.role === 'admin' en el JWT
// como si user.id existe en la tabla administradores.
@Controller('admin/servicios')
@AllowWithoutRole()
@UseGuards(AdministradorGuard)
export class AdminTrazabilidadController {
  constructor(private readonly obtener: ObtenerTrazabilidadAdminUseCase) {}

  @Get(':id/trazabilidad')
  trazabilidad(@Param('id', idValido) id: string) {
    return this.obtener.execute(id);
  }
}
