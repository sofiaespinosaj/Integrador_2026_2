import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { normalizarCorreo } from './register.dto.js';

export class LoginDto {
  @Transform(normalizarCorreo)
  @IsEmail({}, { message: 'Ingresa un correo válido' })
  email: string;

  // Sin regla de fuerza: el login no revela la política de contraseñas.
  @IsString({ message: 'Ingresa tu contraseña' })
  @IsNotEmpty({ message: 'Ingresa tu contraseña' })
  password: string;
}
