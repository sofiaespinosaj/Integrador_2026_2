import { IsArray, IsIn } from 'class-validator';
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../../../legal/domain/documento.js';
import { ROLES_REGISTRABLES, type RolRegistrable } from '../../domain/rol.js';

// Mismas reglas que el registro con contraseña para rol y aceptaciones (RF-30).
export class CompleteRegistrationDto {
  @IsIn(ROLES_REGISTRABLES, { message: 'El rol debe ser cliente o conductor' })
  rol: RolRegistrable;

  // Tipos de documento aceptados; deben ser los del registro del rol (RF-08, RF-09).
  // Se valida de abajo hacia arriba: si falta el campo, el primer mensaje es el de @IsArray.
  @IsIn(TIPOS_DOCUMENTO, { each: true, message: 'El tipo de documento no existe' })
  @IsArray({ message: 'Debes aceptar los documentos del registro' })
  aceptaciones: TipoDocumento[];
}
