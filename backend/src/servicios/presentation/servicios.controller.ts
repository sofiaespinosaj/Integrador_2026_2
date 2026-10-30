import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { ActualizarServicioUseCase } from '../application/actualizar-servicio.use-case.js';
import { CrearServicioUseCase } from '../application/crear-servicio.use-case.js';
import { ListarServiciosUseCase } from '../application/listar-servicios.use-case.js';
import { ObtenerServicioUseCase } from '../application/obtener-servicio.use-case.js';
import { ObtenerTrazabilidadClienteUseCase } from '../application/obtener-trazabilidad-cliente.use-case.js';
import { ObtenerTrackingServicioUseCase } from '../application/obtener-tracking-servicio.use-case.js';
import type { FiltroServicios } from '../domain/servicio.js';
import { ActualizarServicioDto } from './dto/actualizar-servicio.dto.js';
import { CrearServicioDto } from './dto/crear-servicio.dto.js';
import { CrearServicioConPagoDto } from './dto/crear-servicio-con-pago.dto.js';
import { CrearServicioConPagoUseCase } from '../application/crear-servicio-con-pago.use-case.js';
import { GetCatalogoUseCase } from '../application/get-catalogo.use-case.js';
import { ListarVehiculosSeleccionablesUseCase } from '../application/listar-vehiculos-seleccionables.use-case.js';
import { ObtenerReglasUseCase } from '../application/obtener-reglas.use-case.js';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { RequiereAceptacion } from '../../legal/presentation/decorators/requiere-aceptacion.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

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
    private readonly listarServiciosUseCase: ListarServiciosUseCase,
    private readonly obtenerServicioUseCase: ObtenerServicioUseCase,
    private readonly actualizarServicioUseCase: ActualizarServicioUseCase,
    private readonly obtenerTrazabilidadUseCase: ObtenerTrazabilidadClienteUseCase,
    private readonly obtenerTrackingUseCase: ObtenerTrackingServicioUseCase,
    private readonly crearServicioConPagoUseCase: CrearServicioConPagoUseCase,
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
  // HU28: solo CREAR exige haber aceptado la versión vigente de la política de servicio (403 con el código
  // POLITICA_SERVICIO_PENDIENTE si no). Editar, consultar y cancelar NO la exigen: un cliente con un servicio debe
  // poder cancelarlo aunque la política haya cambiado. El guard corre antes del caso de uso.
  @Post()
  @RequiereAceptacion('servicio')
  async crear(
    @CurrentUser() user: AuthUser,
    @Body() dto: CrearServicioDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { servicio, creado } = await this.crearServicioUseCase.execute(user.id, dto);
    res.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
    return servicio;
  }

  // HU21: «Pagar y Agendar» con pasarela digital Megapagos (PSE y Bre-B).
  // Crea el servicio en estado pendiente de pago e inicia la transacción en Megapagos.
  @Post('con-pago')
  @RequiereAceptacion('servicio')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, chat_envio: true, tracking_servicio: true, pqrs_radicar: true, pagos_consulta: true })
  @Throttle({ pagos_iniciar: { ttl: 15 * 60_000, limit: 10 } })
  async crearConPago(
    @CurrentUser() user: AuthUser,
    @Body() dto: CrearServicioConPagoDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const resultado = await this.crearServicioConPagoUseCase.execute(user.id, dto);
    res.status(resultado.creado ? HttpStatus.CREATED : HttpStatus.OK);
    return resultado;
  }

  // HU06 (ampliación) — Mis servicios. Va DESPUÉS de las rutas fijas (catalogo, vehiculos, reglas) para que
  // «:id» no las capture. Sin @RequiereAceptacion ni @PermitePoliticasPendientes: rigen los guards globales.
  @Get()
  listar(@CurrentUser() user: AuthUser, @Query('estado') estado?: string) {
    const filtro = estado ?? 'activos';
    if (filtro !== 'activos' && filtro !== 'historial') throw new BadRequestException('El filtro no es válido');
    return this.listarServiciosUseCase.execute(user.id, filtro as FiltroServicios);
  }

  @Get(':id')
  obtener(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.obtenerServicioUseCase.execute(user.id, id);
  }

  // HU09: hitos alcanzados con la hora del servidor. Sin actor, rol ni motivo. Ajeno o inexistente → 404.
  @Get(':id/trazabilidad')
  trazabilidad(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.obtenerTrazabilidadUseCase.execute(user.id, id);
  }

  // HU12: datos espaciales y de seguimiento en vivo del conductor para el mapa del cliente.
  @Get(':id/tracking')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, chat_envio: true, pagos_iniciar: true, pagos_consulta: true })
  @Throttle({ tracking_servicio: { ttl: 60_000, limit: 60 } })
  tracking(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.obtenerTrackingUseCase.execute(user.id, id);
  }

  // Edita dirección (con sus coordenadas), fecha y hora o indicaciones; solo en «solicitado» y con 2 h o más.
  @Patch(':id')
  actualizar(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() dto: ActualizarServicioDto) {
    return this.actualizarServicioUseCase.execute(user.id, id, dto);
  }

  // HU29: cotizar y cancelar viven en CancelacionServicioController (son las únicas rutas con @PermitePoliticasPendientes).
}
