import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { REGLAS_SOLICITUD } from '../../domain/reglas-solicitud.js';
import type { SolicitudNuevoServicio } from '../../domain/servicio.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Las indicaciones y notas vacías (o solo espacios) cuentan como ausentes.
const recortarOAusente = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const texto = value.trim();
  return texto === '' ? undefined : texto;
};

const MSG_UBICACION = 'La ubicación no es válida';
const MSG_FECHA = 'La fecha y hora no son válidas';
const MSG_DIRECCION = `La dirección debe tener entre ${REGLAS_SOLICITUD.direccion.min} y ${REGLAS_SOLICITUD.direccion.max} caracteres`;

// Cuerpo de POST /servicios (HU06 / HUM4). El ValidationPipe global usa whitelist + forbidNonWhitelisted:
// cualquier otro campo (por ejemplo `precio`) responde 400 «El campo "precio" no está permitido».
export class CrearServicioDto implements SolicitudNuevoServicio {
  // Identificador de la solicitud que genera la app (idempotencia): es el id del servicio.
  @IsUUID('4', { message: 'El identificador de la solicitud no es válido' })
  id!: string;

  @IsUUID('all', { message: 'El tipo de lavado no es válido' })
  tipoLavadoId!: string;

  @IsUUID('all', { message: 'El vehículo no es válido' })
  vehiculoId!: string;

  // Los decoradores se evalúan de abajo hacia arriba y el pipe devuelve el primer mensaje: por eso
  // «obligatoria» y «no es texto» van pegados a la propiedad, antes que los de largo.
  @Transform(recortar)
  @MaxLength(REGLAS_SOLICITUD.direccion.max, { message: MSG_DIRECCION })
  @MinLength(REGLAS_SOLICITUD.direccion.min, { message: MSG_DIRECCION })
  @IsString({ message: 'La dirección es obligatoria' })
  @IsNotEmpty({ message: 'La dirección es obligatoria' })
  direccion!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-90, { message: MSG_UBICACION })
  @Max(90, { message: MSG_UBICACION })
  latitud!: number;

  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-180, { message: MSG_UBICACION })
  @Max(180, { message: MSG_UBICACION })
  longitud!: number;

  // Instante UTC en ISO 8601, siempre terminado en «Z».
  @IsISO8601({ strict: true, strictSeparator: true }, { message: MSG_FECHA })
  @Matches(/Z$/, { message: MSG_FECHA })
  fechaHoraRecogida!: string;

  @IsOptional()
  @Transform(recortarOAusente)
  @MaxLength(REGLAS_SOLICITUD.indicacionesMax, {
    message: `Las indicaciones no pueden pasar de ${REGLAS_SOLICITUD.indicacionesMax} caracteres`,
  })
  @IsString({ message: 'Las indicaciones de acceso no son válidas' })
  indicacionesAcceso?: string;

  @IsOptional()
  @Transform(recortarOAusente)
  @MaxLength(REGLAS_SOLICITUD.notasMax, {
    message: `Las notas no pueden pasar de ${REGLAS_SOLICITUD.notasMax} caracteres`,
  })
  @IsString({ message: 'Las notas no son válidas' })
  notas?: string;

  @IsOptional()
  @Transform(recortar)
  @IsUUID('all', { message: 'El lavadero no es válido' })
  lavaderoId?: string;
}
