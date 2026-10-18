import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EvidenciaAdicionalDto {
  @IsUrl({ require_protocol: true }, { message: 'La URL de la evidencia debe ser válida' })
  @Matches(/\.(jpg|jpeg|png|webp|mp4|mov)(\?.*)?$/i, {
    message: 'Formato de archivo no permitido. Solo se admiten imágenes (JPG, PNG, WEBP) o videos (MP4, MOV)',
  })
  @IsNotEmpty({ message: 'La URL de la evidencia es obligatoria' })
  archivoUrl!: string;

  @IsIn(['foto', 'video'], { message: 'El tipo de evidencia debe ser "foto" o "video"' })
  @IsNotEmpty({ message: 'El tipo de evidencia es obligatorio' })
  tipo!: 'foto' | 'video';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}
