import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PqrsService } from '../application/pqrs.service.js';
import { ActualizarPqrsAdminDto } from './dto/actualizar-pqrs-admin.dto.js';
import { ConsultarPqrsDto } from './dto/consultar-pqrs.dto.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { AdministradorGuard } from '../../admin-dashboard/presentation/administrador.guard.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

@Controller('admin/pqrs')
@AllowWithoutRole()
@UseGuards(AdministradorGuard)
export class AdminPqrsController {
  constructor(private readonly pqrsService: PqrsService) {}

  @Get()
  async listar(@Query() query: ConsultarPqrsDto) {
    return this.pqrsService.adminListar(query);
  }

  @Get(':id')
  async detalle(@Param('id', idValido) id: string) {
    return this.pqrsService.adminObtenerDetalle(id);
  }

  @Patch(':id')
  async actualizar(
    @Param('id', idValido) id: string,
    @Body() dto: ActualizarPqrsAdminDto,
  ) {
    return this.pqrsService.adminActualizar(id, dto);
  }
}
