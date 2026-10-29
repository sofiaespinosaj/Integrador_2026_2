import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

// Sin espacios, guiones ni paréntesis: «300 123-4567» llega como «3001234567». Cadena vacía = quitar el teléfono.
export const normalizarTelefono = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s\-().]/g, '') : value;

export class UpdateTelefonoDto {
  @Transform(normalizarTelefono)
  @IsString({ message: 'Ingresa un número de teléfono válido' })
  @Matches(/^(\+?[0-9]{7,15})?$/, { message: 'Ingresa un número de teléfono válido (de 7 a 15 dígitos)' })
  telefono!: string;
}
