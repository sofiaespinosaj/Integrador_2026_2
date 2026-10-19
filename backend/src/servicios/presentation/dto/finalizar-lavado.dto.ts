import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FinalizarLavadoDto {
  @IsString({ message: 'La ruta de la fotografía final debe ser texto' })
  @MaxLength(250, { message: 'La ruta de la fotografía final no puede exceder 250 caracteres' })
  @Matches(/^servicios\/[a-zA-Z0-9_-]+\/(?!.*\.\.)[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i, {
    message:
      'La ruta de la fotografía final debe iniciar por servicios/{id}/, tener extensión de imagen permitida (JPG, PNG, WEBP) y no contener secuencias de navegación (.. ni //)',
  })
  @IsNotEmpty({ message: 'La fotografía final de entrega es obligatoria' })
  archivoPath!: string;

  @IsOptional()
  @IsIn(['foto'], { message: 'El tipo de evidencia solo puede ser foto' })
  tipo?: 'foto';

  @IsOptional()
  @Transform(recortar)
  @IsString({ message: 'La nota debe ser texto' })
  @MaxLength(500, { message: 'La nota no puede exceder 500 caracteres' })
  nota?: string;
}

