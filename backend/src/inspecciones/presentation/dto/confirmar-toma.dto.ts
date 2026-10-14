import { IsBoolean, IsOptional } from 'class-validator';

// Cuerpo (opcional) de POST /servicios/:id/inspeccion/fotos/:fotoId/confirmar. Quién confirma sale del token y la hora la pone la
// base. `aceptoAdvertencias` solo importa si la toma tiene avisos: es la aceptación EXPLÍCITA del conductor (RF-22).
export class ConfirmarTomaDto {
  @IsOptional()
  @IsBoolean({ message: 'La aceptación no es válida' })
  aceptoAdvertencias?: boolean;
}
