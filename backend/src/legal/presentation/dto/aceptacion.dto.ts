import { IsIn } from 'class-validator';
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../../domain/documento.js';

// Sirve para el cuerpo de POST /aceptaciones y para la consulta de GET /aceptaciones/estado.
export class AceptacionDto {
  @IsIn(TIPOS_DOCUMENTO, { message: 'El tipo de documento no existe' })
  tipo!: TipoDocumento;
}
