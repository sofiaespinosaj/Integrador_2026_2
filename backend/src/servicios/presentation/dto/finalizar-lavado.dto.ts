import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FinalizarLavadoDto {
  @ValidateIf((o) => !o.archivoUrl && !o.fotoFinalUrl)
  @IsString({ message: 'La ruta de la fotografía final debe ser texto' })
  @MaxLength(250, { message: 'La ruta de la fotografía final no puede exceder 250 caracteres' })
  @Matches(/^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i, {
    message:
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
  })
  @IsNotEmpty({ message: 'La fotografía final de entrega es obligatoria' })
  archivoPath?: string;

  @ValidateIf((o) => !o.archivoPath && !o.fotoFinalUrl)
  @IsString({ message: 'La ruta o URL de la fotografía final debe ser texto' })
  @MaxLength(500, { message: 'La URL de la fotografía final no puede exceder 500 caracteres' })
  @Matches(/\.(jpg|jpeg|png|webp)(\?.*)?$/i, {
    message: 'Formato de fotografía no permitido. Solo se admiten imágenes (JPG, PNG, WEBP)',
  })
  @IsNotEmpty({ message: 'La fotografía final de entrega es obligatoria' })
  archivoUrl?: string;

  @ValidateIf((o) => !o.archivoPath && !o.archivoUrl)
  @IsString({ message: 'La ruta o URL de la fotografía final debe ser texto' })
  @MaxLength(500, { message: 'La URL de la fotografía final no puede exceder 500 caracteres' })
  @Matches(/\.(jpg|jpeg|png|webp)(\?.*)?$/i, {
    message: 'Formato de fotografía no permitido. Solo se admiten imágenes (JPG, PNG, WEBP)',
  })
  @IsOptional()
  fotoFinalUrl?: string;

  @IsOptional()
  @IsIn(['foto'], { message: 'El tipo de evidencia solo puede ser foto' })
  tipo?: 'foto';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}

