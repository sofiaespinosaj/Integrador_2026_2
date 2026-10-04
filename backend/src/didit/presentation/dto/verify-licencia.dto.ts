import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyLicenciaStatusDto {
  @IsString()
  @IsNotEmpty()
  session_id!: string;
}
