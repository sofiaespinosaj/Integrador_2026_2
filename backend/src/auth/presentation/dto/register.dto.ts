import { Transform } from 'class-transformer';
import { IsArray, IsEmail, IsIn, IsString, Matches } from 'class-validator';
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../../../legal/domain/documento.js';
import { MSG_PASSWORD, PASSWORD_REGEX } from '../../domain/password.js';
import { ROLES_REGISTRABLES, type RolRegistrable } from '../../domain/rol.js';

// Correo sin espacios y en minúsculas (RF-09).
export const normalizarCorreo = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(normalizarCorreo)
  @IsEmail({}, { message: 'Ingresa un correo válido' })
  email: string;

  @IsString({ message: MSG_PASSWORD })
  @Matches(PASSWORD_REGEX, { message: MSG_PASSWORD })
  password: string;

  @IsIn(ROLES_REGISTRABLES, { message: 'El rol debe ser cliente o conductor' })
  rol: RolRegistrable;

  // Tipos de documento aceptados; deben ser los del registro del rol (RF-08, RF-09).
  // Se valida de abajo hacia arriba: si falta el campo, el primer mensaje es el de @IsArray.
  @IsIn(TIPOS_DOCUMENTO, { each: true, message: 'El tipo de documento no existe' })
  @IsArray({ message: 'Debes aceptar los documentos del registro' })
  aceptaciones: TipoDocumento[];
}
