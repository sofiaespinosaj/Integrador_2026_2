import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, UseFilters } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { ObtenerConductorAsignadoUseCase } from '../application/obtener-conductor-asignado.use-case.js';
import { FiltroErroresFotoPerfil } from './filtro-errores-foto-perfil.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU44 · RF-05, RF-07 — El conductor asignado a un servicio del CLIENTE que hace la petición. `:id` es el servicio; el cliente no envía el id
// del conductor. Rigen todos los guards globales. Solo el rol cliente.
@Controller('servicios/:id/conductor')
@UseFilters(FiltroErroresFotoPerfil)
export class ConductorAsignadoController {
  constructor(private readonly obtener: ObtenerConductorAsignadoUseCase) {}

  @Get()
  @Roles('cliente')
  conductor(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.obtener.execute({ userId: user.id, rol: user.role ?? '' }, id);
  }
}
