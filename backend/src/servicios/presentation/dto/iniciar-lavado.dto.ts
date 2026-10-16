import { Transform, Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength, ValidateNested } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EvidenciaItemDto {
  @IsUrl({ require_protocol: true }, { message: 'La URL de la evidencia debe ser válida' })
  @IsNotEmpty({ message: 'La URL de la evidencia es obligatoria' })
  archivoUrl!: string;

  @IsOptional()
  @IsIn(['foto', 'video'], { message: 'El tipo de evidencia debe ser "foto" o "video"' })
  tipo?: 'foto' | 'video' = 'foto';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}

export class IniciarLavadoDto {
  @ValidateNested({ each: true })
  @Type(() => EvidenciaItemDto)
  @ArrayMinSize(1, { message: 'Debes adjuntar al menos una fotografía de evidencia' })
  @IsArray({ message: 'Las evidencias deben ser una lista' })
  evidencias!: EvidenciaItemDto[];
}
