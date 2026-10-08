import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ESTADOS_SERVICIO, type EstadoServicio } from '../../domain/matriz-transiciones.js';
import { MSG_MOTIVO_LARGO } from '../../domain/mensajes-transicion.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Cuerpo de POST /servicios/:id/transicion. SOLO esto: el actor y el rol salen del token, y la hora la pone la base;
// el pipe global (whitelist + forbidNonWhitelisted) rechaza cualquier otro campo, como `actor`, `rol` o `hora`.
export class TransicionDto {
  @IsIn(ESTADOS_SERVICIO, { message: 'El estado actual no es válido' })
  estadoEsperado!: EstadoServicio;

  @IsIn(ESTADOS_SERVICIO, { message: 'El estado de destino no es válido' })
  estadoDestino!: EstadoServicio;

  // Obligatorio solo en las intervenciones del admin; el caso de uso decide (y mide mínimo y máximo).
  @IsOptional()
  @Transform(recortar)
  @MaxLength(1000, { message: MSG_MOTIVO_LARGO })
  // class-validator evalúa de abajo hacia arriba: «es texto» va último para que sea el primer mensaje.
  @IsString({ message: 'El motivo no es válido' })
  motivo?: string;

  // Solo al asignar.
  @IsOptional()
  @IsUUID(undefined, { message: 'El conductor no es válido' })
  conductorId?: string;
}
