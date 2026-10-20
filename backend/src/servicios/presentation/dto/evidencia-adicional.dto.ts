import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EvidenciaAdicionalDto {
  @IsString({ message: 'La ruta de la evidencia debe ser texto' })
  @MaxLength(250, { message: 'La ruta de la evidencia no puede exceder 250 caracteres' })
  @Matches(/^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|mp4|mov)$/i, {
    message:
      'La ruta de la evidencia debe iniciar por servicios/{id}/, tener extensión permitida (JPG, PNG, WEBP, MP4, MOV) y no contener secuencias de navegación (.. ni //)',
  })
  @IsNotEmpty({ message: 'La evidencia es obligatoria' })
  archivoPath!: string;

  @IsIn(['foto', 'video'], { message: 'El tipo de evidencia debe ser "foto" o "video"' })
  @IsNotEmpty({ message: 'El tipo de evidencia es obligatorio' })
  tipo!: 'foto' | 'video';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}
