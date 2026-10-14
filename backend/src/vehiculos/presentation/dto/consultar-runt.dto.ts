import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * DTO para el endpoint POST /vehiculos/runt-consultar.
 * Valida y sanitiza placa y cédula antes de encolar en el microservicio RUNT.
 */
export class ConsultarRuntDto {
  @IsNotEmpty({ message: 'La placa es obligatoria.' })
  @IsString({ message: 'La placa debe ser una cadena de texto.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : value))
  @MinLength(5, { message: 'La placa debe tener al menos 5 caracteres.' })
  @MaxLength(6, { message: 'La placa debe tener máximo 6 caracteres.' })
  @Matches(/^[A-Z0-9]{5,6}$/, {
    message: 'La placa debe tener formato alfanumérico válido (ej: ABC123 o OUI42G).',
  })
  placa!: string;

  @IsNotEmpty({ message: 'La cédula es obligatoria.' })
  @IsString({ message: 'La cédula debe ser una cadena de texto.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\.\s\-_,]/g, '').trim() : value))
  @Matches(/^\d{5,12}$/, {
    message: 'La cédula debe contener exclusivamente entre 5 y 12 dígitos numéricos.',
  })
  cedula!: string;
}
