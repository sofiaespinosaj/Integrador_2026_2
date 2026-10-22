import { IsBoolean, IsIn } from 'class-validator';
import type { EstadoLavadero } from '../../domain/lavadero.entity.js';

export class ActualizarEstadoLavaderoDto {
  @IsIn(['activo', 'inactivo'], { message: 'El estado debe ser activo o inactivo' })
  estado: EstadoLavadero;

  @IsBoolean({ message: 'visibleEnCatalogo debe ser un valor booleano' })
  visibleEnCatalogo: boolean;
}
