import { Equals, IsIn } from 'class-validator';
import { ROLES_REGISTRABLES, type RolRegistrable } from '../../domain/rol.js';

// Mismas reglas que el registro con contraseña para rol y aceptaciones (RF-30).
export class CompleteRegistrationDto {
  @IsIn(ROLES_REGISTRABLES, { message: 'El rol debe ser cliente o conductor' })
  rol: RolRegistrable;

  @Equals(true, { message: 'Debes aceptar los términos y condiciones' })
  aceptaTerminos: boolean;

  @Equals(true, { message: 'Debes aceptar la política de privacidad' })
  aceptaPrivacidad: boolean;
}
