import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EvidenciaAdicionalDto {
  @ValidateIf((o) => !o.archivoUrl)
  @IsString({ message: 'La ruta de la evidencia debe ser texto' })
  @Matches(/\.(jpg|jpeg|png|webp|mp4|mov)(\?.*)?$/i, {
    message: 'Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)',
  })
  @IsNotEmpty({ message: 'La evidencia es obligatoria' })
  archivoPath?: string;

  @ValidateIf((o) => !o.archivoPath)
  @IsString({ message: 'La ruta o URL de la evidencia debe ser texto' })
  @Matches(/\.(jpg|jpeg|png|webp|mp4|mov)(\?.*)?$/i, {
    message: 'Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)',
  })
  @IsNotEmpty({ message: 'La evidencia es obligatoria' })
  archivoUrl?: string;

  @IsIn(['foto', 'video'], { message: 'El tipo de evidencia debe ser "foto" o "video"' })
  @IsNotEmpty({ message: 'El tipo de evidencia es obligatorio' })
  tipo!: 'foto' | 'video';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}
