import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser, type RequestAutenticada } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { ListarLavaderosUseCase } from '../application/listar-lavaderos.use-case.js';
import { AsignarLavaderoUseCase } from '../application/asignar-lavadero.use-case.js';
import { ObtenerLavaderoPorIdUseCase } from '../application/obtener-lavadero-por-id.use-case.js';
import { ListarTiposPorLavaderoUseCase } from '../application/listar-tipos-por-lavadero.use-case.js';
import { CrearLavaderoUseCase } from '../application/crear-lavadero.use-case.js';
import { ActualizarLavaderoUseCase } from '../application/actualizar-lavadero.use-case.js';
import { ActualizarEstadoLavaderoUseCase } from '../application/actualizar-estado-lavadero.use-case.js';
import { CrearTipoLavadoUseCase } from '../application/crear-tipo-lavado.use-case.js';
import { ActualizarTipoLavadoUseCase } from '../application/actualizar-tipo-lavado.use-case.js';
import { EliminarTipoLavadoUseCase } from '../application/eliminar-tipo-lavado.use-case.js';
import { ListarServiciosLavaderoUseCase } from '../application/listar-servicios-lavadero.use-case.js';
import { ObtenerMiLavaderoUseCase } from '../application/obtener-mi-lavadero.use-case.js';
import { ObtenerGananciasLavaderoUseCase } from '../application/obtener-ganancias-lavadero.use-case.js';
import { AsignarLavaderoDto } from './dto/asignar-lavadero.dto.js';
import { LavaderoSalidaDto } from './dto/lavadero-salida.dto.js';
import { TipoLavadoLavaderoSalidaDto } from './dto/tipo-lavado-lavadero-salida.dto.js';
import { CrearLavaderoDto } from './dto/crear-lavadero.dto.js';
import { ActualizarLavaderoDto } from './dto/actualizar-lavadero.dto.js';
import { ActualizarEstadoLavaderoDto } from './dto/actualizar-estado-lavadero.dto.js';
import { CrearTipoLavadoDto } from './dto/crear-tipo-lavado.dto.js';
import { ActualizarTipoLavadoDto } from './dto/actualizar-tipo-lavado.dto.js';
import { ServicioLavaderoSalidaDto } from './dto/servicio-lavadero-salida.dto.js';

@Controller('lavaderos')
export class LavaderosController {
  constructor(
    private readonly listarLavaderos: ListarLavaderosUseCase,
    private readonly asignarLavadero: AsignarLavaderoUseCase,
    private readonly obtenerLavaderoPorId: ObtenerLavaderoPorIdUseCase,
    private readonly listarTiposPorLavadero: ListarTiposPorLavaderoUseCase,
    private readonly crearLavaderoUseCase: CrearLavaderoUseCase,
    private readonly actualizarLavaderoUseCase: ActualizarLavaderoUseCase,
    private readonly actualizarEstadoLavaderoUseCase: ActualizarEstadoLavaderoUseCase,
    private readonly crearTipoLavadoUseCase: CrearTipoLavadoUseCase,
    private readonly actualizarTipoLavadoUseCase: ActualizarTipoLavadoUseCase,
    private readonly eliminarTipoLavadoUseCase: EliminarTipoLavadoUseCase,
    private readonly listarServiciosLavaderoUseCase: ListarServiciosLavaderoUseCase,
    private readonly obtenerMiLavaderoUseCase: ObtenerMiLavaderoUseCase,
    private readonly obtenerGananciasLavaderoUseCase: ObtenerGananciasLavaderoUseCase,
  ) {}

  private extractToken(authHeader?: string, req?: Request): string {
    const header = authHeader || req?.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      return header.substring(7);
    }
    return header || '';
  }

  /**
   * GET /lavaderos
   * Lista todos los lavaderos activos visibles en catálogo.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  async listar(
    @Headers('authorization') authHeader?: string,
    @Req() req?: Request,
  ): Promise<LavaderoSalidaDto[]> {
    const token = this.extractToken(authHeader, req);
    const lavaderos = await this.listarLavaderos.execute(token);
    return lavaderos.map(LavaderoSalidaDto.fromEntity);
  }

  /**
   * GET /lavaderos/mi-lavadero
   * Obtiene el lavadero registrado por el usuario autenticado actual.
   * Se declara antes de :id para evitar colisión de rutas en NestJS.
   */
  /**
   * GET /lavaderos/mis-ganancias
   * Resumen de ganancias acumuladas sin retirar, transferidas y desglose de liquidaciones del lavadero.
   */
  @Get('mis-ganancias')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async obtenerMisGanancias(
    @CurrentUser() user: AuthUser,
  ) {
    return this.obtenerGananciasLavaderoUseCase.execute(user.id);
  }

  @Get('mi-lavadero')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async obtenerMiLavadero(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Headers('authorization') authHeader?: string,
  ): Promise<LavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const lavadero = await this.obtenerMiLavaderoUseCase.execute(token, user.id);
    if (!lavadero) {
      throw new NotFoundException('No tienes ningún lavadero registrado');
    }
    return LavaderoSalidaDto.fromEntity(lavadero);
  }

  /**
   * PATCH /lavaderos/mi-lavadero
   * HU24 Criterio 1: Permite al encargado actualizar los datos operativos de su establecimiento:
   * teléfono, horarios de atención, foto del local, dirección y coordenadas.
   */
  @Patch('mi-lavadero')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async actualizarMiLavadero(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() dto: ActualizarLavaderoDto,
    @Headers('authorization') authHeader?: string,
  ): Promise<LavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const lavadero = await this.obtenerMiLavaderoUseCase.execute(token, user.id);
    if (!lavadero) {
      throw new NotFoundException('No tienes ningún lavadero registrado para actualizar');
    }
    const actualizado = await this.actualizarLavaderoUseCase.execute(token, lavadero.id, user, dto);
    return LavaderoSalidaDto.fromEntity(actualizado);
  }

  /**
   * GET /lavaderos/mi-lavadero/servicios
   * HU24 Criterio 3: Muestra los servicios asignados al lavadero del encargado:
   * - Activos: servicios en estados operativos en curso.
   * - Historial: exclusivamente servicios finalizados (estado = 'servicio_finalizado').
   * - Privacidad estricta: NO expone datos personales de clientes.
   */
  @Get('mi-lavadero/servicios')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async listarMisServicios(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Query('filtro') filtro: string | undefined,
    @Headers('authorization') authHeader?: string,
  ): Promise<ServicioLavaderoSalidaDto[]> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const lavadero = await this.obtenerMiLavaderoUseCase.execute(token, user.id);
    if (!lavadero) {
      throw new NotFoundException('No tienes ningún lavadero registrado');
    }
    const filtroValido = filtro === 'historial' ? 'historial' : 'activos';
    const servicios = await this.listarServiciosLavaderoUseCase.execute(
      token,
      lavadero.id,
      user,
      filtroValido,
    );
    return servicios.map(ServicioLavaderoSalidaDto.fromEntity);
  }

  /**
   * POST /lavaderos
   * Registra un nuevo establecimiento lavadero asociado al usuario autenticado.
   */
  @Post()
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.CREATED)
  async crear(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() dto: CrearLavaderoDto,
    @Headers('authorization') authHeader?: string,
  ): Promise<LavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const lavadero = await this.crearLavaderoUseCase.execute(token, user.id, dto);
    return LavaderoSalidaDto.fromEntity(lavadero);
  }

  /**
   * PATCH /lavaderos/:id
   * Actualiza los datos operativos de un lavadero (restringido al propietario o admin).
   */
  @Patch(':id')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Body() dto: ActualizarLavaderoDto,
    @Headers('authorization') authHeader?: string,
  ): Promise<LavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const actualizado = await this.actualizarLavaderoUseCase.execute(token, id, user, dto);
    return LavaderoSalidaDto.fromEntity(actualizado);
  }

  /**
   * PATCH /lavaderos/:id/estado
   * Actualiza el estado (activo/inactivo) y la visibilidad en catálogo del lavadero.
   */
  @Patch(':id/estado')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async actualizarEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarEstadoLavaderoDto,
    @Req() req: RequestAutenticada,
    @Headers('authorization') authHeader?: string,
  ): Promise<LavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const lavadero = await this.actualizarEstadoLavaderoUseCase.execute(
      token,
      id,
      dto.estado,
      dto.visibleEnCatalogo,
    );
    return LavaderoSalidaDto.fromEntity(lavadero);
  }

  /**
   * GET /lavaderos/:id/servicios
   * HU24 Criterio 3: Consulta de servicios para un lavadero por id (activos vs historial).
   */
  @Get(':id/servicios')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async listarServiciosPorLavadero(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Query('filtro') filtro: string | undefined,
    @Headers('authorization') authHeader?: string,
  ): Promise<ServicioLavaderoSalidaDto[]> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const filtroValido = filtro === 'historial' ? 'historial' : 'activos';
    const servicios = await this.listarServiciosLavaderoUseCase.execute(
      token,
      id,
      user,
      filtroValido,
    );
    return servicios.map(ServicioLavaderoSalidaDto.fromEntity);
  }

  /**
   * POST /lavaderos/:id/tipos-lavado
   * Registra un paquete/tipo de lavado en el catálogo del lavadero.
   */
  @Post(':id/tipos-lavado')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.CREATED)
  async crearTipoLavado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CrearTipoLavadoDto,
    @Req() req: RequestAutenticada,
    @Headers('authorization') authHeader?: string,
  ): Promise<TipoLavadoLavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const tipo = await this.crearTipoLavadoUseCase.execute(token, id, dto);
    return TipoLavadoLavaderoSalidaDto.fromEntity(tipo);
  }

  /**
   * PATCH /lavaderos/:id/tipos-lavado/:tipoId
   * HU24 Criterio 2: Actualiza un paquete/tipo de lavado existente en el catálogo.
   */
  @Patch(':id/tipos-lavado/:tipoId')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.OK)
  async actualizarTipoLavado(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('tipoId', ParseUUIDPipe) tipoId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ActualizarTipoLavadoDto,
    @Req() req: RequestAutenticada,
    @Headers('authorization') authHeader?: string,
  ): Promise<TipoLavadoLavaderoSalidaDto> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    const tipo = await this.actualizarTipoLavadoUseCase.execute(token, id, tipoId, user, dto);
    return TipoLavadoLavaderoSalidaDto.fromEntity(tipo);
  }

  /**
   * DELETE /lavaderos/:id/tipos-lavado/:tipoId
   * HU24 Criterio 2: Elimina un paquete de lavado del catálogo.
   */
  @Delete(':id/tipos-lavado/:tipoId')
  @Roles('lavadero', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminarTipoLavado(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('tipoId', ParseUUIDPipe) tipoId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: RequestAutenticada,
    @Headers('authorization') authHeader?: string,
  ): Promise<void> {
    const token = req.accessToken || this.extractToken(authHeader, req);
    await this.eliminarTipoLavadoUseCase.execute(token, id, tipoId, user);
  }

  /**
   * GET /lavaderos/:id
   * Obtiene los detalles de un lavadero específico.
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async obtenerDetalle(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authHeader?: string,
    @Req() req?: Request,
  ): Promise<LavaderoSalidaDto> {
    const token = this.extractToken(authHeader, req);
    const lavadero = await this.obtenerLavaderoPorId.execute(id, token);
    return LavaderoSalidaDto.fromEntity(lavadero);
  }

  /**
   * GET /lavaderos/:id/tipos-lavado
   * Lista los paquetes de lavado específicos ofrecidos por un lavadero aliado.
   */
  @Get(':id/tipos-lavado')
  @HttpCode(HttpStatus.OK)
  async listarTipos(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Headers('authorization') authHeader?: string,
    @Req() req?: Request,
  ): Promise<TipoLavadoLavaderoSalidaDto[]> {
    const token = this.extractToken(authHeader, req);
    const tipos = await this.listarTiposPorLavadero.execute(id, token, user);
    return tipos.map(TipoLavadoLavaderoSalidaDto.fromEntity);
  }

  /**
   * POST /lavaderos/asignar
   * Devuelve un lavadero basado en la elección manual o el cálculo de distancia.
   */
  @Post('asignar')
  @HttpCode(HttpStatus.OK)
  async asignar(
    @Headers('authorization') authHeader: string | undefined,
    @Req() req: Request,
    @Body() dto: AsignarLavaderoDto,
  ): Promise<LavaderoSalidaDto> {
    const token = this.extractToken(authHeader, req);
    const lavadero = await this.asignarLavadero.execute(
      token,
      dto.lavaderoId,
      dto.latitud,
      dto.longitud,
    );
    return LavaderoSalidaDto.fromEntity(lavadero);
  }
}
