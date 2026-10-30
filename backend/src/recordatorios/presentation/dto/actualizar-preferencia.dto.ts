import { IsBoolean } from 'class-validator';

export class ActualizarPreferenciaRecordatoriosDto {
  @IsBoolean()
  recibir_recordatorios_lavado!: boolean;
}

