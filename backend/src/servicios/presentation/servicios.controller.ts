import { Body, Controller, Get, HttpStatus, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CrearServicioUseCase } from '../application/crear-servicio.use-case.js';
import { CrearServicioDto } from './dto/crear-servicio.dto.js';
import { GetCatalogoUseCase } from '../application/get-catalogo.use-case.js';
import { ListarVehiculosSeleccionablesUseCase } from '../application/listar-vehiculos-seleccionables.use-case.js';
import { ObtenerReglasUseCase } from '../application/obtener-reglas.use-case.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

// Solo los clientes eligen tipo de lavado y vehículo y piden el servicio. El precio nunca viene del
// cliente: los GET no reciben cuerpo y POST /servicios solo acepta los campos de CrearServicioDto
// (el pipe global rechaza cualquier otro, p. ej. `precio`).
@Controller('servicios')
@Roles('cliente')
export class ServiciosController {
  constructor(
    private readonly getCatalogoUseCase: GetCatalogoUseCase,
    private readonly listarVehiculosUseCase: ListarVehiculosSeleccionablesUseCase,
    private readonly obtenerReglasUseCase: ObtenerReglasUseCase,
    private readonly crearServicioUseCase: CrearServicioUseCase,
  ) {}

  @Get('catalogo')
  async getCatalogo(@Req() req: RequestAutenticada) {
    return this.getCatalogoUseCase.execute(req.accessToken);
  }

  @Get('vehiculos')
  async getVehiculos(@CurrentUser() user: AuthUser) {
    return this.listarVehiculosUseCase.execute(user.id);
  }

  // Reglas de horario y plazo con la hora del servidor (HU06): la app arma las franjas con esto.
  @Get('reglas')
  getReglas() {
    return this.obtenerReglasUseCase.execute();
  }

  // HU06: crea el servicio en estado «solicitado». 201 al crear; 200 si es el reintento de una solicitud
  // ya creada por el mismo cliente (idempotencia por `id`).
  // HU28: aquí se agrega `@RequiereAceptacion('servicio')` (y su mensaje en requiere-aceptacion.guard.ts);
  // en la app, la casilla va en solicitar/resumen. No hace falta cambiar nada más de esta ruta.
  @Post()
  async crear(
    @CurrentUser() user: AuthUser,
    @Body() dto: CrearServicioDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { servicio, creado } = await this.crearServicioUseCase.execute(user.id, dto);
    res.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
    return servicio;
  }
}
