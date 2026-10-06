import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../../domain/documento.js';

// Sirve para la consulta de GET /aceptaciones/estado (solo `tipo`: un `version` ahí es un campo no permitido).
export class AceptacionDto {
  @IsIn(TIPOS_DOCUMENTO, { message: 'El tipo de documento no existe' })
  tipo!: TipoDocumento;
}

// Cuerpo de POST /aceptaciones (HU28). `version` es OPCIONAL: es la versión que la persona vio al aceptar. El servidor
// sigue decidiendo la vigente; si `version` viene y no es la vigente responde 409 y no registra nada. Quien no la envía
// (registro, autorización biométrica, re-aceptación, conductor) se comporta como siempre.
export class AceptarDto extends AceptacionDto {
  @IsOptional()
  @Matches(/^[0-9A-Za-z.-]{1,20}$/, { message: 'La versión no es válida' })
  @IsString({ message: 'La versión no es válida' })
  version?: string;
}
