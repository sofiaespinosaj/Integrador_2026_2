import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminDashboardService } from '../application/admin-dashboard.service.js';
import { AllowWithoutRole } from '../../auth/presentation/decorators/allow-without-role.decorator.js';
import { AdministradorGuard } from './administrador.guard.js';
import {
  ActualizarLavaderoAdminDto,
  ActualizarTipoLavadoAdminDto,
  CrearLavaderoAdminDto,
  CrearTipoLavadoAdminDto,
  GuardarDatosBancariosLavaderoAdminDto,
} from './dto/lavaderos-admin.dto.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU24 Criterio 4: Creación y Gestión de Lavaderos por el Administrador General
// Permite al administrador crear lavaderos institucionales (usuario_id NULL) y administrar
// el CRUD completo de sus tipos de lavado y cuenta bancaria asociada.
@Controller('admin/lavaderos')
@AllowWithoutRole()
@UseGuards(AdministradorGuard)
export class AdminLavaderosController {
  constructor(private readonly servicio: AdminDashboardService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  crearLavadero(@Body() body: CrearLavaderoAdminDto) {
    return this.servicio.crearLavadero(body);
  }

  @Patch(':id')
  actualizarLavadero(@Param('id', idValido) id: string, @Body() body: ActualizarLavaderoAdminDto) {
    return this.servicio.actualizarLavadero(id, body);
  }

  @Get(':id/tipos-lavado')
  listarTiposPorLavadero(@Param('id', idValido) id: string) {
    return this.servicio.listarTiposPorLavadero(id);
  }

  @Post(':id/tipos-lavado')
  @HttpCode(HttpStatus.CREATED)
  crearTipoLavado(@Param('id', idValido) id: string, @Body() body: CrearTipoLavadoAdminDto) {
    return this.servicio.crearTipoLavado(id, body);
  }

  @Patch(':id/tipos-lavado/:tipoId')
  actualizarTipoLavado(
    @Param('id', idValido) id: string,
    @Param('tipoId', idValido) tipoId: string,
    @Body() body: ActualizarTipoLavadoAdminDto,
  ) {
    return this.servicio.actualizarTipoLavado(id, tipoId, body);
  }

  @Delete(':id/tipos-lavado/:tipoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  eliminarTipoLavado(@Param('id', idValido) id: string, @Param('tipoId', idValido) tipoId: string) {
    return this.servicio.eliminarTipoLavado(id, tipoId);
  }

  @Get(':id/datos-bancarios')
  obtenerDatosBancarios(@Param('id', idValido) id: string) {
    return this.servicio.obtenerDatosBancariosLavadero(id);
  }

  @Post(':id/datos-bancarios')
  @HttpCode(HttpStatus.OK)
  guardarDatosBancarios(
    @Param('id', idValido) id: string,
    @Body() body: GuardarDatosBancariosLavaderoAdminDto,
  ) {
    return this.servicio.guardarDatosBancariosLavadero(id, body);
  }
}
