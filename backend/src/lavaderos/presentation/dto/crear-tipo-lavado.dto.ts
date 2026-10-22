import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CrearTipoLavadoDto {
  @IsString({ message: 'El nombre del servicio es obligatorio' })
  @IsNotEmpty({ message: 'El nombre del servicio no puede estar vacío' })
  @MaxLength(100, { message: 'El nombre del servicio no puede superar 100 caracteres' })
  nombre: string;

  @IsString({ message: 'La descripción es obligatoria' })
  @MaxLength(500, { message: 'La descripción no puede superar 500 caracteres' })
  descripcion: string;

  @IsNumber({}, { message: 'El precio base debe ser un número' })
  @Min(0, { message: 'El precio base no puede ser negativo' })
  @Max(10_000_000, { message: 'El precio base no puede superar 10.000.000' })
  precioBase: number;

  @IsInt({ message: 'La duración en minutos debe ser un número entero' })
  @Min(5, { message: 'La duración debe ser de al menos 5 minutos' })
  @Max(1440, { message: 'La duración no puede superar 1440 minutos (24 horas)' })
  duracionMinutos: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
