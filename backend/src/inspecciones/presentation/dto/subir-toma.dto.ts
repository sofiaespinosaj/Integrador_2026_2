import { IsOptional, IsString, MaxLength } from 'class-validator';

// Campos de texto de POST /servicios/:id/inspeccion/fotos (multipart; la foto va en el campo `file`). SOLO estos dos: el actor y el
// rol salen del token y la hora la pone la base; el pipe global (whitelist + forbidNonWhitelisted) rechaza cualquier otro campo.
// Son opcionales a propósito: si faltan o no sirven, el caso de uso responde con su código estable (ANGULO_NO_VALIDO,
// CLAVE_TOMA_INVALIDA) en lugar de un mensaje genérico de validación.
export class SubirTomaDto {
  @IsOptional()
  @MaxLength(100, { message: 'El ángulo no es válido' })
  @IsString({ message: 'El ángulo no es válido' })
  angulo?: string;

  @IsOptional()
  @MaxLength(100, { message: 'La clave de la toma no es válida' })
  @IsString({ message: 'La clave de la toma no es válida' })
  claveToma?: string;
}
