import { IsString, Matches } from 'class-validator';

// Cuerpo de POST /cuenta/biometria/reaceptar: la versión de la autorización biométrica que la persona vio al aceptar de nuevo.
// El servidor decide cuál es la vigente (409 VERSION_NO_VIGENTE si no coincide).
export class ReaceptarBiometriaDto {
  @Matches(/^[0-9A-Za-z.-]{1,20}$/, { message: 'La versión no es válida' })
  @IsString({ message: 'La versión no es válida' })
  version!: string;
}
