import {
  IsString,
  IsOptional,
  IsInt,
  Min,
  Max,
  Matches,
  MaxLength,
  IsNumber,
} from 'class-validator';

/**
 * DTO para el endpoint POST /vehiculos/confirmar.
 * Contiene los datos crudos devueltos por el OCR (sin edición del usuario).
 * Todas las validaciones se aplican con class-validator; el pipe global
 * lanzará BadRequestException automáticamente si alguna falla.
 */
export class ConfirmarVehiculoDto {
  // ─── Campos críticos ──────────────────────────────────────────────────────

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}[0-9]{3}$|^[A-Z]{3}[0-9]{2}[A-Z]$/, {
    message: 'La placa debe tener formato ABC123 (carro) o ABC12D (moto).',
  })
  placa?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  numeroMotor?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  chasis?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^[A-HJ-NPR-Z0-9]{17}$/, {
    message: 'El VIN debe tener exactamente 17 caracteres alfanuméricos válidos (ISO 3779).',
  })
  vin?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  licenciaTransito?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  cedulaPropietario?: string | null;

  // ─── Identificación del vehículo ──────────────────────────────────────────

  @IsOptional()
  @IsString()
  @MaxLength(60)
  marca?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  linea?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  modelo?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  cilindraje?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  claseVehiculo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  tipoCarroceria?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  combustible?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  servicio?: string | null;

  // ─── Capacidades ──────────────────────────────────────────────────────────

  @IsOptional()
  @IsInt()
  @Min(0)
  capacidadPasajeros?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  capacidadCarga?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  numeroEjes?: number | null;

  // ─── Propietario y expedición ─────────────────────────────────────────────

  @IsOptional()
  @IsString()
  @MaxLength(120)
  propietarioNombres?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  fechaExpedicion?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  fechaMatricula?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  autoridadTransito?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  declaracionImportacion?: string | null;

  @IsOptional()
  @IsString()
  limitacionPropiedad?: string | null;

  @IsOptional()
  @IsNumber()
  puertas?: number | null;

  @IsOptional()
  @IsString()
  potenciaHp?: string | null;

  @IsOptional()
  @IsString()
  restricciones?: string | null;

  // ─── Metadata OCR (se almacena pero no se muestra al usuario) ─────────────

  @IsOptional()
  @IsNumber()
  confianzaGeneral?: number | null;
}
