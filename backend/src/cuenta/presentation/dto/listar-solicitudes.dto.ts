import { IsIn, IsOptional } from 'class-validator';

// Filtros de GET /admin/solicitudes-eliminacion. Todos opcionales.
export class ListarSolicitudesDto {
  @IsOptional()
  @IsIn(['en_proceso', 'completada', 'fallida', 'rechazada'], { message: 'El estado no es válido' })
  estado?: 'en_proceso' | 'completada' | 'fallida' | 'rechazada';

  @IsOptional()
  @IsIn(['eliminacion', 'revocacion', 'reactivacion'], { message: 'El tipo no es válido' })
  tipo?: 'eliminacion' | 'revocacion' | 'reactivacion';

  @IsOptional()
  @IsIn(['true', 'false'], { message: 'diditPendiente debe ser true o false' })
  diditPendiente?: 'true' | 'false';
}
