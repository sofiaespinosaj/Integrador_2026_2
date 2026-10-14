import { IsOptional, IsNumber, IsUUID, Max, Min } from 'class-validator';

export class AsignarLavaderoDto {
  @IsOptional()
  @IsUUID('4', { message: 'El ID del lavadero debe ser un UUID válido.' })
  lavaderoId?: string;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'La latitud debe ser un número decimal válido.' })
  @Min(-90, { message: 'La latitud debe estar entre -90 y 90.' })
  @Max(90, { message: 'La latitud debe estar entre -90 y 90.' })
  latitud?: number;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'La longitud debe ser un número decimal válido.' })
  @Min(-180, { message: 'La longitud debe estar entre -180 y 180.' })
  @Max(180, { message: 'La longitud debe estar entre -180 y 180.' })
  longitud?: number;
}
