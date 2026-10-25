import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ESTADOS_PQRS, type EstadoPqrs } from '../../domain/pqrs.js';

export class ActualizarPqrsAdminDto {
  @IsOptional()
  @IsEnum(ESTADOS_PQRS, {
    message: `El estado debe ser uno de: ${ESTADOS_PQRS.join(', ')}`,
  })
  estado?: EstadoPqrs;

  @IsOptional()
  @IsString({ message: 'La respuesta debe ser una cadena de texto' })
  @MaxLength(4000, { message: 'La respuesta no puede superar los 4000 caracteres' })
  respuesta_admin?: string;
}
