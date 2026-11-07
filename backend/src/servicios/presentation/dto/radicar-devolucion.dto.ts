import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class RadicarDevolucionDto {
  @IsString({ message: 'El banco debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La entidad bancaria es obligatoria' })
  banco!: string;

  @IsIn(['Ahorros', 'Corriente', 'Deposito_Bajo_Monto'], {
    message: 'El tipo de cuenta debe ser Ahorros, Corriente o Deposito_Bajo_Monto',
  })
  tipo_cuenta!: 'Ahorros' | 'Corriente' | 'Deposito_Bajo_Monto';

  @IsString({ message: 'El número de cuenta debe ser una cadena' })
  @Matches(/^\d{5,20}$/, {
    message: 'El número de cuenta debe tener entre 5 y 20 dígitos numéricos',
  })
  numero_cuenta!: string;

  @IsString({ message: 'La confirmación del número de cuenta debe ser una cadena' })
  @Matches(/^\d{5,20}$/, {
    message: 'La confirmación del número de cuenta debe tener entre 5 y 20 dígitos numéricos',
  })
  confirmacion_cuenta!: string;

  @IsOptional()
  @IsString({ message: 'El motivo de cancelación debe ser texto' })
  @MaxLength(500, { message: 'El motivo de cancelación no puede exceder 500 caracteres' })
  motivo_cancelacion?: string;
}

