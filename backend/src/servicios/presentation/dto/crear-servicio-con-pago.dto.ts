import { Type } from 'class-transformer';
import { IsDefined, ValidateNested } from 'class-validator';
import { CrearServicioDto } from './crear-servicio.dto.js';
import { DatosPagoDto } from '../../../pagos/presentation/dto/datos-pago.dto.js';
import type { SolicitudNuevoServicioConPago } from '../../application/crear-servicio-con-pago.use-case.js';

// Cuerpo de POST /servicios/con-pago (HU21): la solicitud de HU06 más los datos del pago en `pago`.
export class CrearServicioConPagoDto extends CrearServicioDto implements SolicitudNuevoServicioConPago {
  @IsDefined({ message: 'Los datos del pago son obligatorios' })
  @ValidateNested()
  @Type(() => DatosPagoDto)
  pago!: DatosPagoDto;
}
