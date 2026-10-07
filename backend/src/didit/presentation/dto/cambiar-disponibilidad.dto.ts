import { IsBoolean } from 'class-validator';

export class CambiarDisponibilidadDto {
  @IsBoolean()
  en_linea!: boolean;
}
