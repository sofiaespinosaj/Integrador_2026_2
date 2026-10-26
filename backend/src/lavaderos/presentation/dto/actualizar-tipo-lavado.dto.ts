import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ActualizarTipoLavadoDto {
  @IsOptional()
  @IsString({ message: 'El nombre del servicio debe ser texto' })
  @MaxLength(100, { message: 'El nombre del servicio no puede superar 100 caracteres' })
  nombre?: string;

  @IsOptional()
  @IsString({ message: 'La descripción debe ser texto' })
  @MaxLength(500, { message: 'La descripción no puede superar 500 caracteres' })
  descripcion?: string;

  @IsOptional()
  @IsNumber({}, { message: 'El precio base debe ser un número' })
  @Min(0, { message: 'El precio base no puede ser negativo' })
  @Max(10_000_000, { message: 'El precio base no puede superar 10.000.000' })
  precioBase?: number;

  @IsOptional()
  @IsInt({ message: 'La duración en minutos debe ser un número entero' })
  @Min(5, { message: 'La duración debe ser de al menos 5 minutos' })
  @Max(1440, { message: 'La duración no puede superar 1440 minutos (24 horas)' })
  duracionMinutos?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
