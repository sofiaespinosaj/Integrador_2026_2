import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { CuentaRepository, type SolicitudResumen } from '../application/cuenta.repository.js';
import { ListarSolicitudesDto } from './dto/listar-solicitudes.dto.js';

// Lectura para el administrador (la pantalla es de la HU26). Sin UUID de la persona ni ids de sesión de Didit (RF-56, RF-57).
@Controller('admin/solicitudes-eliminacion')
export class AdminSolicitudesController {
  constructor(private readonly cuentas: CuentaRepository) {}

  @Get()
  @Roles('admin')
  listar(@Query() { estado, tipo, diditPendiente }: ListarSolicitudesDto): Promise<SolicitudResumen[]> {
    return this.cuentas.listarSolicitudes({
      estado,
      tipo,
      diditPendiente: diditPendiente === undefined ? undefined : diditPendiente === 'true',
    });
  }
}
