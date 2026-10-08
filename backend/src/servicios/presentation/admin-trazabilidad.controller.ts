import { BadRequestException, Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ObtenerTrazabilidadAdminUseCase } from '../application/obtener-trazabilidad-admin.use-case.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU09 (RF-20) — Trazabilidad para el administrador, sin pantalla. Rigen TODOS los guards globales (sesión, estado de la
// cuenta, rol, políticas): no usa ningún decorador que los salte.
@Controller('admin/servicios')
@Roles('admin')
export class AdminTrazabilidadController {
  constructor(private readonly obtener: ObtenerTrazabilidadAdminUseCase) {}

  @Get(':id/trazabilidad')
  trazabilidad(@Param('id', idValido) id: string) {
    return this.obtener.execute(id);
  }
}
