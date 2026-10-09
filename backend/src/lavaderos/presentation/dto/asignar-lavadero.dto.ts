import { IsOptional, IsNumber, IsUUID } from 'class-validator';

export class AsignarLavaderoDto {
  @IsOptional()
  @IsUUID('4', { message: 'El ID del lavadero debe ser un UUID válido.' })
  lavaderoId?: string;

  @IsOptional()
  @IsNumber({}, { message: 'La latitud debe ser un número decimal.' })
  latitud?: number;

  @IsOptional()
  @IsNumber({}, { message: 'La longitud debe ser un número decimal.' })
  longitud?: number;
}
