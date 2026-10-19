import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EvidenciaItemDto {
  @ValidateIf((o) => !o.archivoUrl)
  @IsString({ message: 'La ruta de la evidencia debe ser texto' })
  @MaxLength(250, { message: 'La ruta de la evidencia no puede exceder 250 caracteres' })
  @Matches(/^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|mp4|mov)$/i, {
    message:
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
  })
  @IsNotEmpty({ message: 'La evidencia es obligatoria' })
  archivoPath?: string;

  @ValidateIf((o) => !o.archivoPath)
  @IsString({ message: 'La ruta o URL de la evidencia debe ser texto' })
  @MaxLength(500, { message: 'La URL de la evidencia no puede exceder 500 caracteres' })
  @Matches(/\.(jpg|jpeg|png|webp|mp4|mov)(\?.*)?$/i, {
    message: 'Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)',
  })
  @IsNotEmpty({ message: 'La evidencia es obligatoria' })
  archivoUrl?: string;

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
  @ArrayMaxSize(8, { message: 'No puedes enviar más de 8 evidencias en el lote inicial' })
  @IsArray({ message: 'Las evidencias deben ser una lista' })
  evidencias!: EvidenciaItemDto[];
}
