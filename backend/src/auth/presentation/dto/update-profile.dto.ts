import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsNotEmpty()
  names!: string;

  @IsString()
  @IsNotEmpty()
  lastNames!: string;

  @IsString()
  @IsNotEmpty()
  documentNumber!: string;

  @IsOptional()
  @IsString()
  birthDate?: string;

  @IsOptional()
  @IsString()
  bloodType?: string;

  @IsOptional()
  @IsString()
  expeditionDate?: string;

  @IsOptional()
  @IsString()
  expeditionPlace?: string;

  @IsOptional()
  @IsString()
  gender?: string;
}

