import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshDto {
  @IsString({ message: 'Falta el refresh token' })
  @IsNotEmpty({ message: 'Falta el refresh token' })
  refreshToken: string;
}
