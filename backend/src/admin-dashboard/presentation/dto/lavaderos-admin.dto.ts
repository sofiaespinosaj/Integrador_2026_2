import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CrearLavaderoAdminDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @IsNotEmpty({ message: 'El nombre no puede estar vacío' })
  @MaxLength(100)
  nombre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  nit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(25)
  telefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  horarios?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitud?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitud?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fotoUrl?: string;

  @IsOptional()
  @IsString()
  estado?: string;

  @IsOptional()
  @IsBoolean()
  visibleEnCatalogo?: boolean;
}

export class ActualizarLavaderoAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  nit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(25)
  telefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  horarios?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitud?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitud?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fotoUrl?: string;

  @IsOptional()
  @IsString()
  estado?: string;

  @IsOptional()
  @IsBoolean()
  visibleEnCatalogo?: boolean;
}

export class CrearTipoLavadoAdminDto {
  @IsString({ message: 'El nombre del servicio es obligatorio' })
  @IsNotEmpty({ message: 'El nombre no puede estar vacío' })
  @MaxLength(100)
  nombre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descripcion?: string;

  @IsNumber({}, { message: 'El precio base debe ser un número' })
  @Min(0)
  @Max(10_000_000)
  precioBase!: number;

  @IsInt({ message: 'La duración debe ser un número entero' })
  @Min(5)
  @Max(1440)
  duracionMinutos!: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class ActualizarTipoLavadoAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descripcion?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10_000_000)
  precioBase?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(1440)
  duracionMinutos?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class GuardarDatosBancariosLavaderoAdminDto {
  @IsString({ message: 'El titular de la cuenta es obligatorio' })
  @IsNotEmpty({ message: 'El titular de la cuenta no puede estar vacío' })
  @MaxLength(150)
  titularNombre!: string;

  @IsString({ message: 'El tipo de documento es obligatorio' })
  @IsNotEmpty({ message: 'El tipo de documento no puede estar vacío' })
  @MaxLength(10)
  tipoDocumento!: string;

  @IsString({ message: 'El número de documento es obligatorio' })
  @IsNotEmpty({ message: 'El número de documento no puede estar vacío' })
  @MaxLength(30)
  numeroDocumento!: string;

  @IsString({ message: 'El banco es obligatorio' })
  @IsNotEmpty({ message: 'El banco no puede estar vacío' })
  @MaxLength(80)
  banco!: string;

  @IsString({ message: 'El tipo de cuenta es obligatorio' })
  @IsNotEmpty({ message: 'El tipo de cuenta no puede estar vacío' })
  @MaxLength(40)
  tipoCuenta!: string;

  @IsString({ message: 'El número de cuenta es obligatorio' })
  @IsNotEmpty({ message: 'El número de cuenta no puede estar vacío' })
  @MaxLength(50)
  numeroCuenta!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  correoNotificacion?: string;
}
