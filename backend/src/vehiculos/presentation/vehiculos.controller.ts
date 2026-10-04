import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { RequiereAceptacion } from '../../legal/presentation/decorators/requiere-aceptacion.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { ProcesarTarjetaOCRUseCase } from '../application/procesar-tarjeta-ocr.use-case.js';
import { ConfirmarVehiculoUseCase } from '../application/confirmar-vehiculo.use-case.js';
import { ListarVehiculosUseCase } from '../application/listar-vehiculos.use-case.js';
import { ActualizarVehiculoUseCase } from '../application/actualizar-vehiculo.use-case.js';
import { EliminarVehiculoUseCase } from '../application/eliminar-vehiculo.use-case.js';
import type { ResultadoOCRTarjeta, VehiculoRegistrado } from '../domain/tarjeta-propiedad.entity.js';
import { RuntGateway, type EncolarRuntResult, type RuntJobStatusResult } from '../domain/vehiculos.gateway.js';
import { ConfirmarVehiculoDto } from './dto/confirmar-vehiculo.dto.js';
import { ConsultarRuntDto } from './dto/consultar-runt.dto.js';
import type { ConfirmarVehiculoResult } from '../application/confirmar-vehiculo.use-case.js';
import type { ActualizarVehiculoResult } from '../application/actualizar-vehiculo.use-case.js';

@Controller('vehiculos')
export class VehiculosController {
  constructor(
    private readonly procesarTarjetaOCR: ProcesarTarjetaOCRUseCase,
    private readonly confirmarVehiculo: ConfirmarVehiculoUseCase,
    private readonly listarVehiculos: ListarVehiculosUseCase,
    private readonly actualizarVehiculo: ActualizarVehiculoUseCase,
    private readonly eliminarVehiculo: EliminarVehiculoUseCase,
    private readonly runtGateway: RuntGateway,
  ) {}

  /**
   * POST /vehiculos/runt-consultar
   * Permite encolar manualmente una consulta al RUNT con placa y cédula validadas.
   * Requiere autenticación JWT para prevenir abusos de scraping y ataques DoS.
   */
  @Post('runt-consultar')
  @HttpCode(HttpStatus.ACCEPTED)
  async consultarRunt(
    @Body() dto: ConsultarRuntDto,
  ): Promise<EncolarRuntResult> {
    return this.runtGateway.consultarVehiculo(dto.placa, dto.cedula);
  }

  /**
   * GET /vehiculos/runt-status/:jobId
   * Consulta el estado del scraping del RUNT y devuelve los datos cuando esté 'Procesado'.
   * Requiere autenticación JWT y valida formato UUID del jobId.
   */
  @Get('runt-status/:jobId')
  @HttpCode(HttpStatus.OK)
  async consultarEstadoRunt(
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ): Promise<RuntJobStatusResult> {
    return this.runtGateway.consultarEstado(jobId);
  }

  /**
   * POST /vehiculos/runt-cancelar/:jobId
   * Cancela una consulta al RUNT en proceso o pendiente si el usuario sale de la pantalla.
   */
  @Post('runt-cancelar/:jobId')
  @HttpCode(HttpStatus.OK)
  async cancelarRunt(
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ): Promise<{ success: boolean; mensaje: string }> {
    const cancelado = await this.runtGateway.cancelarVehiculo(jobId);
    return { success: cancelado, mensaje: cancelado ? 'Consulta cancelada.' : 'No se pudo cancelar o ya había finalizado.' };
  }

  /**
   * GET /vehiculos
   * Devuelve todos los vehículos registrados del cliente autenticado.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  async listarMisVehiculos(
    @CurrentUser() user: AuthUser,
  ): Promise<VehiculoRegistrado[]> {
    return this.listarVehiculos.execute(user.id);
  }


  /**
   * POST /vehiculos/ocr-tarjeta
   * Recibe la imagen de la tarjeta de propiedad, la envía al microservicio OCR
   * y devuelve los 24 campos extraídos en modo de solo lectura para el frontend.
   *
   * Requiere sesión activa + biometría aceptada (HU31).
   */
  @Post('ocr-tarjeta')
  @HttpCode(HttpStatus.OK)
  @RequiereAceptacion('biometria')
  @UseInterceptors(FileInterceptor('file'))
  async procesarTarjeta(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, any>,
  ): Promise<ResultadoOCRTarjeta> {
    const lado = body?.lado as string | undefined;
    return this.procesarTarjetaOCR.execute(file, lado);
  }

  /**
   * POST /vehiculos/confirmar
   * Persiste el vehículo en la BD con los datos devueltos por el OCR.
   * El user_id se extrae del token JWT — nunca del body.
   * La placa se valida como única a nivel de negocio y de BD (UNIQUE constraint).
   */
  @Post('confirmar')
  @HttpCode(HttpStatus.CREATED)
  @RequiereAceptacion('biometria')
  async confirmar(
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmarVehiculoDto,
  ): Promise<ConfirmarVehiculoResult> {
    return this.confirmarVehiculo.execute(user.id, {
      placa:                   dto.placa ?? null,
      numeroMotor:             dto.numeroMotor ?? null,
      chasis:                  dto.chasis ?? null,
      vin:                     dto.vin ?? null,
      licenciaTransito:        dto.licenciaTransito ?? null,
      cedulaPropietario:       dto.cedulaPropietario ?? null,
      marca:                   dto.marca ?? null,
      linea:                   dto.linea ?? null,
      modelo:                  dto.modelo ?? null,
      cilindraje:              dto.cilindraje ?? null,
      color:                   dto.color ?? null,
      claseVehiculo:           dto.claseVehiculo ?? null,
      tipoCarroceria:          dto.tipoCarroceria ?? null,
      combustible:             dto.combustible ?? null,
      servicio:                dto.servicio ?? null,
      capacidadCarga:          dto.capacidadCarga ?? null,
      numeroEjes:              dto.numeroEjes ?? null,
      propietarioNombres:      dto.propietarioNombres ?? null,
      fechaExpedicion:         dto.fechaExpedicion ?? null,
      fechaMatricula:          dto.fechaMatricula ?? null,
      autoridadTransito:       dto.autoridadTransito ?? null,
      declaracionImportacion:  dto.declaracionImportacion ?? null,
      puertas:                 dto.puertas ?? null,
      soatInfo:                dto.soatInfo ?? null,
      rtmInfo:                 dto.rtmInfo ?? null,
      confianzaGeneral:        dto.confianzaGeneral ?? null,
    });
  }

  /**
   * PUT /vehiculos/:id
   * Actualiza los datos de un vehículo existente tras un re-escaneo de su tarjeta.
   * Valida pertenencia al usuario y coincidencia estricta de placa.
   */
  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @RequiereAceptacion('biometria')
  async actualizar(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmarVehiculoDto,
  ): Promise<ActualizarVehiculoResult> {
    return this.actualizarVehiculo.execute(id, user.id, {
      placa:                   dto.placa ?? null,
      numeroMotor:             dto.numeroMotor ?? null,
      chasis:                  dto.chasis ?? null,
      vin:                     dto.vin ?? null,
      licenciaTransito:        dto.licenciaTransito ?? null,
      cedulaPropietario:       dto.cedulaPropietario ?? null,
      marca:                   dto.marca ?? null,
      linea:                   dto.linea ?? null,
      modelo:                  dto.modelo ?? null,
      cilindraje:              dto.cilindraje ?? null,
      color:                   dto.color ?? null,
      claseVehiculo:           dto.claseVehiculo ?? null,
      tipoCarroceria:          dto.tipoCarroceria ?? null,
      combustible:             dto.combustible ?? null,
      servicio:                dto.servicio ?? null,
      capacidadCarga:          dto.capacidadCarga ?? null,
      numeroEjes:              dto.numeroEjes ?? null,
      propietarioNombres:      dto.propietarioNombres ?? null,
      fechaExpedicion:         dto.fechaExpedicion ?? null,
      fechaMatricula:          dto.fechaMatricula ?? null,
      autoridadTransito:       dto.autoridadTransito ?? null,
      declaracionImportacion:  dto.declaracionImportacion ?? null,
      puertas:                 dto.puertas ?? null,
      soatInfo:                dto.soatInfo ?? null,
      rtmInfo:                 dto.rtmInfo ?? null,
      confianzaGeneral:        dto.confianzaGeneral ?? null,
    });
  }

  /**
   * DELETE /vehiculos/:id
   * Elimina un vehículo registrado de la base de datos si pertenece al usuario autenticado.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequiereAceptacion('biometria')
  async eliminar(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<{ success: boolean; mensaje: string }> {
    return this.eliminarVehiculo.execute(id, user.id);
  }
}

