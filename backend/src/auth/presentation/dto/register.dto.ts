import { Transform } from 'class-transformer';
import { Equals, IsEmail, IsIn, IsString, Matches } from 'class-validator';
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

  @Equals(true, { message: 'Debes aceptar los términos y condiciones' })
  aceptaTerminos: boolean;

  @Equals(true, { message: 'Debes aceptar la política de privacidad' })
  aceptaPrivacidad: boolean;
}
