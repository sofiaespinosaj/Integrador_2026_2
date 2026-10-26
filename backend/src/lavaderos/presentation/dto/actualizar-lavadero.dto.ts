import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { EstadoLavadero } from '../../domain/lavadero.entity.js';

export class ActualizarLavaderoDto {
  @IsOptional()
  @IsString({ message: 'El nombre comercial debe ser un texto' })
  @MaxLength(100, { message: 'El nombre comercial no puede superar 100 caracteres' })
  nombre?: string;

  @IsOptional()
  @IsString({ message: 'El NIT debe ser un texto' })
  @MaxLength(30, { message: 'El NIT no puede superar 30 caracteres' })
  nit?: string;

  @IsOptional()
  @IsString({ message: 'El teléfono debe ser un texto' })
  @MaxLength(25, { message: 'El teléfono no puede superar 25 caracteres' })
  telefono?: string;

  @IsOptional()
  @IsString({ message: 'Los horarios deben ser un texto' })
  @MaxLength(150, { message: 'Los horarios no pueden superar 150 caracteres' })
  horarios?: string;

  @IsOptional()
  @IsString({ message: 'La dirección debe ser un texto' })
  @MaxLength(200, { message: 'La dirección no puede superar 200 caracteres' })
  direccion?: string;

  @IsOptional()
  @IsNumber({}, { message: 'La latitud debe ser un número decimal válido' })
  @Min(-90, { message: 'La latitud debe estar entre -90 y 90' })
  @Max(90, { message: 'La latitud debe estar entre -90 y 90' })
  latitud?: number;

  @IsOptional()
  @IsNumber({}, { message: 'La longitud debe ser un número decimal válido' })
  @Min(-180, { message: 'La longitud debe estar entre -180 y 180' })
  @Max(180, { message: 'La longitud debe estar entre -180 y 180' })
  longitud?: number;

  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'fotoUrl debe ser una URL válida' })
  @MaxLength(500, { message: 'fotoUrl no puede superar 500 caracteres' })
  fotoUrl?: string;

  @IsOptional()
  @IsIn(['activo', 'inactivo'], { message: 'El estado debe ser activo o inactivo' })
  estado?: EstadoLavadero;

  @IsOptional()
  @IsBoolean({ message: 'visibleEnCatalogo debe ser un valor booleano' })
  visibleEnCatalogo?: boolean;
}
