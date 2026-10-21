import { IsOptional, IsString, MaxLength } from 'class-validator';

// Cuerpo de POST /servicios/:id/inspeccion-final/excepciones. SOLO estos dos campos: el actor sale del token y la hora la pone la base;
// el pipe global (whitelist + forbidNonWhitelisted) rechaza cualquier otro campo, así que NO hay texto libre (D6). Son opcionales a
// propósito: si faltan o no sirven, el caso de uso responde con su código estable (ANGULO_NO_VALIDO, MOTIVO_NO_VALIDO) en lugar de un
// mensaje genérico de validación. El motivo se valida contra la lista cerrada en el caso de uso y, otra vez, en la base.
export class RegistrarExcepcionDto {
  @IsOptional()
  @MaxLength(100, { message: 'El ángulo no es válido' })
  @IsString({ message: 'El ángulo no es válido' })
  angulo?: string;

  @IsOptional()
  @MaxLength(100, { message: 'El motivo no es válido' })
  @IsString({ message: 'El motivo no es válido' })
  motivo?: string;
}
