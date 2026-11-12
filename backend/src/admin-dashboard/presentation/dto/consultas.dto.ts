import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ESTADOS_SERVICIO } from '../../../servicios/domain/matriz-transiciones.js';
import { PAGINA_LIMITE_MAXIMO, type TipoAlerta } from '../../domain/admin-dashboard.js';

export class PaginaQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero' })
  @Min(1, { message: 'page debe ser mayor o igual a 1' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero' })
  @Min(1, { message: 'limit debe ser mayor o igual a 1' })
  @Max(PAGINA_LIMITE_MAXIMO, { message: `limit no puede superar ${PAGINA_LIMITE_MAXIMO}` })
  limit?: number;
}

export class RangoQueryDto {
  @IsOptional()
  @IsISO8601({}, { message: 'desde debe ser una fecha ISO (YYYY-MM-DD)' })
  desde?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'hasta debe ser una fecha ISO (YYYY-MM-DD)' })
  hasta?: string;
}

export class ServiciosQueryDto extends PaginaQueryDto {
  @IsOptional()
  @IsIn([...ESTADOS_SERVICIO], { message: 'estado no válido' })
  estado?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'desde debe ser una fecha ISO (YYYY-MM-DD)' })
  desde?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'hasta debe ser una fecha ISO (YYYY-MM-DD)' })
  hasta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cliente?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  conductor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  placa?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'fecha debe ser una fecha ISO (YYYY-MM-DD)' })
  fecha?: string;
}

export class ConductoresQueryDto extends PaginaQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  estado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  disponibilidad?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  buscar?: string;
}

export class ClientesQueryDto extends PaginaQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buscar?: string;

  @IsOptional()
  @IsString()
  @IsIn(['verificado', 'sin_verificar'], { message: 'estado debe ser verificado o sin_verificar' })
  estado?: string;
}

export class VehiculosQueryDto extends PaginaQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buscar?: string;
}

const TIPOS: TipoAlerta[] = ['reporte_escalado', 'ia_baja_confianza', 'rostro_fallido', 'conductor_pendiente', 'solicitud_devolucion'];

export class AlertasQueryDto {
  @IsOptional()
  @IsIn(TIPOS, { message: 'tipo de alerta no válido' })
  tipo?: TipoAlerta;
}

export const ESTADOS_CONDUCTOR_MUTABLES = ['verificado', 'aprobado', 'pendiente', 'rechazado'] as const;
export type EstadoConductorMutable = (typeof ESTADOS_CONDUCTOR_MUTABLES)[number];

export class ActualizarEstadoConductorDto {
  @IsIn([...ESTADOS_CONDUCTOR_MUTABLES], {
    message: 'estado debe ser verificado, aprobado, pendiente o rechazado',
  })
  estado!: EstadoConductorMutable;
}

export class ActualizarEstadoClienteDto {
  @IsBoolean({ message: 'verificado debe ser un booleano' })
  verificado!: boolean;
}

export class DevolucionesQueryDto {
  @IsOptional()
  @IsIn(['pendiente', 'en_proceso', 'reembolsado', 'rechazado', 'todos'], {
    message: 'estado debe ser pendiente, en_proceso, reembolsado, rechazado o todos',
  })
  estado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  busqueda?: string;
}

export class GestionarDevolucionDto {
  @IsIn(['en_proceso', 'reembolsado', 'rechazado'], {
    message: 'estado debe ser en_proceso, reembolsado o rechazado',
  })
  estado!: 'en_proceso' | 'reembolsado' | 'rechazado';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenciaTransferencia?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comprobanteUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivoRechazo?: string;
}

export class CuentasBancariasQueryDto {
  @IsOptional()
  @IsIn(['todos', 'sin_registrar', 'pendiente', 'aprobado', 'rechazado'], {
    message: 'estado debe ser todos, sin_registrar, pendiente, aprobado o rechazado',
  })
  estado?: string;

  @IsOptional()
  @IsIn(['todos', 'conductor', 'lavadero'], {
    message: 'rol debe ser todos, conductor o lavadero',
  })
  rol?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  busqueda?: string;
}

export class RechazarCuentaBancariaDto {
  @IsString({ message: 'El motivo de rechazo es obligatorio' })
  @MaxLength(500, { message: 'El motivo no puede superar 500 caracteres' })
  motivo!: string;
}

export class NominaConductoresQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'periodo debe tener formato YYYY-MM' })
  periodo?: string; // YYYY-MM
}

export class DispersarNominaConductorDto {
  @IsString({ message: 'El periodo es obligatorio (formato YYYY-MM)' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'El periodo debe tener el formato YYYY-MM' })
  periodo!: string;

  @IsString({ message: 'La referencia o comprobante de dispersión es obligatoria' })
  @MaxLength(150)
  referencia!: string;
}

export class LiquidacionLavaderosQueryDto {
  @IsOptional()
  @IsISO8601({}, { message: 'desde debe ser una fecha ISO (YYYY-MM-DD)' })
  desde?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'hasta debe ser una fecha ISO (YYYY-MM-DD)' })
  hasta?: string;
}

export class DispersarLiquidacionLavaderosDto {
  @IsUUID('all', { message: 'El lavaderoId debe ser un UUID válido' })
  lavaderoId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  periodoNomina?: string;

  @IsString({ message: 'La referencia o comprobante de dispersión es obligatoria' })
  @MaxLength(150)
  referencia!: string;
}
