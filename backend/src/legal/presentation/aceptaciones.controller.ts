import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { Rol } from '../../auth/domain/rol.js';
import { PermiteCuenta } from '../../cuenta/presentation/decorators/permite-cuenta.decorator.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import {
  AceptacionesService,
  type DocumentoPendiente,
  type EstadoAceptacion,
} from '../application/aceptaciones.service.js';
import type { Aceptacion } from '../domain/documento.js';
import { PermitePoliticasPendientes } from './decorators/permite-politicas-pendientes.decorator.js';
import { AceptacionDto, AceptarDto } from './dto/aceptacion.dto.js';

// Contrato de aceptaciones (design.md §5.2 y §7). Exigen rol: RolesGuard ya garantiza que no es null.
// Se pueden usar con documentos pendientes: son las que permiten ponerse al día (RF-13).
@Controller('aceptaciones')
@PermitePoliticasPendientes()
// Una cuenta desactivada (biometría revocada) puede leer y aceptar documentos: lo necesita para reactivarse (HU33, RF-72).
@PermiteCuenta('desactivada')
export class AceptacionesController {
  constructor(private readonly aceptaciones: AceptacionesService) {}

  @Get('estado')
  estado(@CurrentUser() user: AuthUser, @Query() { tipo }: AceptacionDto): Promise<EstadoAceptacion> {
    return this.aceptaciones.estado(user.id, user.role as Rol, tipo);
  }

  @Get('pendientes')
  pendientes(@CurrentUser() user: AuthUser): Promise<DocumentoPendiente[]> {
    return this.aceptaciones.pendientes(user.id, user.role as Rol);
  }

  @Post()
  aceptar(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() { tipo, version }: AceptarDto,
  ): Promise<Aceptacion> {
    return this.aceptaciones.aceptar(req.accessToken, user.id, user.role as Rol, tipo, version);
  }
}
