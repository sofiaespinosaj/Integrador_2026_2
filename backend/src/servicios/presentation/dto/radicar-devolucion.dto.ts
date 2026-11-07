import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  BANCOS_COLOMBIA,
  type BancoColombia,
} from '../../../datos-bancarios/domain/entidades-bancarias.js';

export class RadicarDevolucionDto {
  @IsString({ message: 'El banco debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La entidad bancaria es obligatoria' })
  @IsIn(BANCOS_COLOMBIA, {
    message: 'La entidad bancaria seleccionada no es válida',
  })
  banco!: BancoColombia;

  @IsIn(['Ahorros', 'Corriente', 'Deposito_Bajo_Monto'], {
    message: 'El tipo de cuenta debe ser Ahorros, Corriente o Deposito_Bajo_Monto',
  })
  tipo_cuenta!: 'Ahorros' | 'Corriente' | 'Deposito_Bajo_Monto';

  @IsOptional()
  @IsString({ message: 'El número de cuenta debe ser una cadena' })
  @ValidateIf((o) => Boolean(o.numero_cuenta && o.numero_cuenta.trim().length > 0))
  @Matches(/^\d{5,20}$/, {
    message: 'El número de cuenta debe tener entre 5 y 20 dígitos numéricos',
  })
  numero_cuenta?: string;

  @IsOptional()
  @IsString({ message: 'La confirmación del número de cuenta debe ser una cadena' })
  @ValidateIf((o) => Boolean(o.confirmacion_cuenta && o.confirmacion_cuenta.trim().length > 0))
  @Matches(/^\d{5,20}$/, {
    message: 'La confirmación del número de cuenta debe tener entre 5 y 20 dígitos numéricos',
  })
  confirmacion_cuenta?: string;

  @IsOptional()
  @IsString({ message: 'El motivo de cancelación debe ser texto' })
  @MaxLength(500, { message: 'El motivo de cancelación no puede exceder 500 caracteres' })
  motivo_cancelacion?: string;
}

