import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { REGLAS_SOLICITUD } from '../../domain/reglas-solicitud.js';
import type { CambiosServicio } from '../../domain/servicio.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// A diferencia de la creación, aquí un texto vacío NO es «ausente»: es borrar las indicaciones o notas.
const recortarIndicaciones = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const MSG_UBICACION = 'La ubicación no es válida';
const MSG_FECHA = 'La fecha y hora no son válidas';
const MSG_DIRECCION = `La dirección debe tener entre ${REGLAS_SOLICITUD.direccion.min} y ${REGLAS_SOLICITUD.direccion.max} caracteres`;
export const MSG_UBICACION_JUNTA = 'Para cambiar la dirección envía también la ubicación';

// La dirección y sus coordenadas viajan juntas o no viajan: no se guarda una dirección nueva con
// coordenadas viejas (RF-37).
const hayUbicacion = (o: ActualizarServicioDto) =>
  o.direccion !== undefined || o.latitud !== undefined || o.longitud !== undefined;

// Cuerpo de PATCH /servicios/:id (HU06, ampliación). Todos los campos son opcionales; que haya al menos uno
// lo comprueba el caso de uso. El ValidationPipe global usa whitelist + forbidNonWhitelisted: cualquier otro
// campo (`precio`, `estado`, `vehiculoId`, `tipoLavadoId`…) responde 400 «El campo "x" no está permitido».
export class ActualizarServicioDto implements CambiosServicio {
  // Los decoradores se evalúan de abajo hacia arriba y el pipe devuelve el primer mensaje: por eso
  // «va junto con la ubicación» y «obligatoria» van pegados a la propiedad, antes que los de largo.
  @ValidateIf(hayUbicacion)
  @Transform(recortar)
  @MaxLength(REGLAS_SOLICITUD.direccion.max, { message: MSG_DIRECCION })
  @MinLength(REGLAS_SOLICITUD.direccion.min, { message: MSG_DIRECCION })
  @IsString({ message: 'La dirección es obligatoria' })
  @IsNotEmpty({ message: 'La dirección es obligatoria' })
  @IsDefined({ message: MSG_UBICACION_JUNTA })
  direccion?: string;

  @ValidateIf(hayUbicacion)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-90, { message: MSG_UBICACION })
  @Max(90, { message: MSG_UBICACION })
  @IsDefined({ message: MSG_UBICACION_JUNTA })
  latitud?: number;

  @ValidateIf(hayUbicacion)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-180, { message: MSG_UBICACION })
  @Max(180, { message: MSG_UBICACION })
  @IsDefined({ message: MSG_UBICACION_JUNTA })
  longitud?: number;

  // Instante UTC en ISO 8601, siempre terminado en «Z».
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: MSG_FECHA })
  @Matches(/Z$/, { message: MSG_FECHA })
  fechaHoraRecogida?: string;

  // Texto vacío (o null) = borrar las indicaciones.
  @IsOptional()
  @Transform(recortarIndicaciones)
  @MaxLength(REGLAS_SOLICITUD.indicacionesMax, {
    message: `Las indicaciones no pueden pasar de ${REGLAS_SOLICITUD.indicacionesMax} caracteres`,
  })
  @IsString({ message: 'Las indicaciones de acceso no son válidas' })
  indicacionesAcceso?: string | null;

  // Texto vacío (o null) = borrar las notas.
  @IsOptional()
  @Transform(recortarIndicaciones)
  @MaxLength(REGLAS_SOLICITUD.notasMax, {
    message: `Las notas no pueden pasar de ${REGLAS_SOLICITUD.notasMax} caracteres`,
  })
  @IsString({ message: 'Las notas no son válidas' })
  notas?: string | null;
}
