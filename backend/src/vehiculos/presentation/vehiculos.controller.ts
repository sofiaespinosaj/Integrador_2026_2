import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import type { ResultadoOCRTarjeta, VehiculoRegistrado } from '../domain/tarjeta-propiedad.entity.js';
import { ConfirmarVehiculoDto } from './dto/confirmar-vehiculo.dto.js';
import type { ConfirmarVehiculoResult } from '../application/confirmar-vehiculo.use-case.js';
import type { ActualizarVehiculoResult } from '../application/actualizar-vehiculo.use-case.js';

@Controller('vehiculos')
export class VehiculosController {
  constructor(
    private readonly procesarTarjetaOCR: ProcesarTarjetaOCRUseCase,
    private readonly confirmarVehiculo: ConfirmarVehiculoUseCase,
    private readonly listarVehiculos: ListarVehiculosUseCase,
    private readonly actualizarVehiculo: ActualizarVehiculoUseCase,
  ) {}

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
      capacidadPasajeros:      dto.capacidadPasajeros ?? null,
      capacidadCarga:          dto.capacidadCarga ?? null,
      numeroEjes:              dto.numeroEjes ?? null,
      propietarioNombres:      dto.propietarioNombres ?? null,
      fechaExpedicion:         dto.fechaExpedicion ?? null,
      fechaMatricula:          dto.fechaMatricula ?? null,
      autoridadTransito:       dto.autoridadTransito ?? null,
      declaracionImportacion:  dto.declaracionImportacion ?? null,
      limitacionPropiedad:     dto.limitacionPropiedad ?? dto.restricciones ?? null,
      puertas:                 dto.puertas ?? null,
      potenciaHp:              dto.potenciaHp ?? null,
      restricciones:           dto.limitacionPropiedad ?? dto.restricciones ?? null,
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
      capacidadPasajeros:      dto.capacidadPasajeros ?? null,
      capacidadCarga:          dto.capacidadCarga ?? null,
      numeroEjes:              dto.numeroEjes ?? null,
      propietarioNombres:      dto.propietarioNombres ?? null,
      fechaExpedicion:         dto.fechaExpedicion ?? null,
      fechaMatricula:          dto.fechaMatricula ?? null,
      autoridadTransito:       dto.autoridadTransito ?? null,
      declaracionImportacion:  dto.declaracionImportacion ?? null,
      limitacionPropiedad:     dto.limitacionPropiedad ?? dto.restricciones ?? null,
      puertas:                 dto.puertas ?? null,
      potenciaHp:              dto.potenciaHp ?? null,
      restricciones:           dto.limitacionPropiedad ?? dto.restricciones ?? null,
      confianzaGeneral:        dto.confianzaGeneral ?? null,
    });
  }
}

