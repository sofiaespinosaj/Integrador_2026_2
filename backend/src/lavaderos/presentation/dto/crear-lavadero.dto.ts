import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CrearLavaderoDto {
  @IsString({ message: 'El nombre comercial es obligatorio' })
  @IsNotEmpty({ message: 'El nombre comercial no puede estar vacío' })
  @MaxLength(100, { message: 'El nombre comercial no puede superar 100 caracteres' })
  nombre: string;

  @IsString({ message: 'El NIT es obligatorio' })
  @IsNotEmpty({ message: 'El NIT no puede estar vacío' })
  @MaxLength(30, { message: 'El NIT no puede superar 30 caracteres' })
  nit: string;

  @IsString({ message: 'El teléfono es obligatorio' })
  @IsNotEmpty({ message: 'El teléfono no puede estar vacío' })
  @MaxLength(25, { message: 'El teléfono no puede superar 25 caracteres' })
  telefono: string;

  @IsString({ message: 'Los horarios de atención son obligatorios' })
  @IsNotEmpty({ message: 'Los horarios de atención no pueden estar vacíos' })
  @MaxLength(150, { message: 'Los horarios no pueden superar 150 caracteres' })
  horarios: string;

  @IsString({ message: 'La dirección es obligatoria' })
  @IsNotEmpty({ message: 'La dirección no puede estar vacía' })
  @MaxLength(200, { message: 'La dirección no puede superar 200 caracteres' })
  direccion: string;

  @IsNumber({}, { message: 'La latitud debe ser un número decimal válido' })
  @Min(-90, { message: 'La latitud debe estar entre -90 y 90' })
  @Max(90, { message: 'La latitud debe estar entre -90 y 90' })
  latitud: number;

  @IsNumber({}, { message: 'La longitud debe ser un número decimal válido' })
  @Min(-180, { message: 'La longitud debe estar entre -180 y 180' })
  @Max(180, { message: 'La longitud debe estar entre -180 y 180' })
  longitud: number;

  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'fotoUrl debe ser una URL válida' })
  @MaxLength(500, { message: 'fotoUrl no puede superar 500 caracteres' })
  fotoUrl?: string;
}
