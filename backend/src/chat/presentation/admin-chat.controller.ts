import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { ObtenerHistorialAdminUseCase } from '../application/admin-chat.use-case.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('admin/servicios/:id/chat')
@Roles('admin')
export class AdminChatController {
  constructor(private readonly obtenerAdmin: ObtenerHistorialAdminUseCase) {}

  @Get()
  consultarHistorialDisputa(@Param('id', idValido) servicioId: string) {
    return this.obtenerAdmin.execute(servicioId);
  }
}
