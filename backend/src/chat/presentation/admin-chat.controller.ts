import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { AdministradorGuard } from '../../admin-dashboard/presentation/administrador.guard.js';
import { ObtenerHistorialAdminUseCase } from '../application/admin-chat.use-case.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('admin/servicios/:id/chat')
@AllowWithoutRole()
@UseGuards(AdministradorGuard)
export class AdminChatController {
  constructor(private readonly obtenerAdmin: ObtenerHistorialAdminUseCase) {}

  @Get()
  consultarHistorialDisputa(@Param('id', idValido) servicioId: string) {
    return this.obtenerAdmin.execute(servicioId);
  }
}
