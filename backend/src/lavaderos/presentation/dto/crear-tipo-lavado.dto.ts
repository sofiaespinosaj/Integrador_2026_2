import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CrearTipoLavadoDto {
  @IsString({ message: 'El nombre del servicio es obligatorio' })
  @IsNotEmpty({ message: 'El nombre del servicio no puede estar vacío' })
  nombre: string;

  @IsString({ message: 'La descripción es obligatoria' })
  descripcion: string;

  @IsNumber({}, { message: 'El precio base debe ser un número' })
  @Min(0, { message: 'El precio base no puede ser negativo' })
  precioBase: number;

  @IsNumber({}, { message: 'La duración en minutos debe ser un número entero' })
  @Min(5, { message: 'La duración debe ser de al menos 5 minutos' })
  duracionMinutos: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
