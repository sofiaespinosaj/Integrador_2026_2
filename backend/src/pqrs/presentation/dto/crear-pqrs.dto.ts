import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { TIPOS_PQRS, type TipoPqrs } from '../../domain/pqrs.js';

export class CrearPqrsDto {
  @IsEnum(TIPOS_PQRS, {
    message: `El tipo de PQRS debe ser uno de: ${TIPOS_PQRS.join(', ')}`,
  })
  tipo!: TipoPqrs;

  @IsString({ message: 'El asunto debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El asunto es obligatorio' })
  @Length(3, 150, { message: 'El asunto debe tener entre 3 y 150 caracteres' })
  asunto!: string;

  @IsString({ message: 'La descripción debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  @Length(10, 3000, { message: 'La descripción debe tener entre 10 y 3000 caracteres' })
  descripcion!: string;

  @IsOptional()
  @IsUUID('4', { message: 'El identificador del servicio no es un UUID válido' })
  servicio_id?: string;
}
