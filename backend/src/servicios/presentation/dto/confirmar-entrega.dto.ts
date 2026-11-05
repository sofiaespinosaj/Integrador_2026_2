import { IsNumber, Max, Min } from 'class-validator';

const MSG_UBICACION = 'Las coordenadas GPS de entrega no son válidas';

export class ConfirmarEntregaDto {
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-90, { message: MSG_UBICACION })
  @Max(90, { message: MSG_UBICACION })
  latitud!: number;

  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: MSG_UBICACION })
  @Min(-180, { message: MSG_UBICACION })
  @Max(180, { message: MSG_UBICACION })
  longitud!: number;
}

