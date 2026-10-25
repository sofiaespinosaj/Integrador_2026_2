import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ESTADOS_PQRS, TIPOS_PQRS, type EstadoPqrs, type TipoPqrs } from '../../domain/pqrs.js';

export class ConsultarPqrsDto {
  @IsOptional()
  @IsEnum(ESTADOS_PQRS, {
    message: `estado debe ser uno de: ${ESTADOS_PQRS.join(', ')}`,
  })
  estado?: EstadoPqrs;

  @IsOptional()
  @IsEnum(TIPOS_PQRS, {
    message: `tipo debe ser uno de: ${TIPOS_PQRS.join(', ')}`,
  })
  tipo?: TipoPqrs;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  buscar?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero' })
  @Min(1, { message: 'page debe ser mayor o igual a 1' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero' })
  @Min(1, { message: 'limit debe ser mayor o igual a 1' })
  @Max(100, { message: 'limit no puede superar 100' })
  limit?: number;
}
