import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class SolicitarServicioDto {
  @IsUUID('4', { message: 'El ID del vehículo debe ser un UUID válido' })
  @IsNotEmpty({ message: 'El ID del vehículo es obligatorio' })
  vehiculoId: string;

  @IsString({ message: 'El ID del tipo de lavado debe ser un string' })
  @IsNotEmpty({ message: 'El ID del tipo de lavado es obligatorio' })
  tipoLavadoId: string;
}
