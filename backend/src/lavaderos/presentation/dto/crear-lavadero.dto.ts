import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CrearLavaderoDto {
  @IsString({ message: 'El nombre comercial es obligatorio' })
  @IsNotEmpty({ message: 'El nombre comercial no puede estar vacío' })
  nombre: string;

  @IsString({ message: 'El NIT es obligatorio' })
  @IsNotEmpty({ message: 'El NIT no puede estar vacío' })
  nit: string;

  @IsString({ message: 'El teléfono es obligatorio' })
  @IsNotEmpty({ message: 'El teléfono no puede estar vacío' })
  telefono: string;

  @IsString({ message: 'Los horarios de atención son obligatorios' })
  @IsNotEmpty({ message: 'Los horarios de atención no pueden estar vacíos' })
  horarios: string;

  @IsString({ message: 'La dirección es obligatoria' })
  @IsNotEmpty({ message: 'La dirección no puede estar vacía' })
  direccion: string;

  @IsNumber({}, { message: 'La latitud debe ser un número decimal válido' })
  latitud: number;

  @IsNumber({}, { message: 'La longitud debe ser un número decimal válido' })
  longitud: number;

  @IsOptional()
  @IsString()
  fotoUrl?: string;
}
