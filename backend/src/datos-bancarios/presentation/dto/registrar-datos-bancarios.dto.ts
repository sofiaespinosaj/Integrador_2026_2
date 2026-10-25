import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Validate,
  ValidateIf,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import {
  BANCOS_COLOMBIA,
  TIPOS_CUENTA,
  TIPOS_DOCUMENTO,
  type BancoColombia,
  type TipoCuentaBancaria,
  type TipoDocumentoBancario,
} from '../../domain/entidades-bancarias.js';

@ValidatorConstraint({ name: 'esNumeroDocumentoValido', async: false })
export class EsNumeroDocumentoValidoConstraint implements ValidatorConstraintInterface {
  validate(numeroDocumento: string, args: ValidationArguments) {
    if (typeof numeroDocumento !== 'string') return false;
    const obj = args.object as RegistrarDatosBancariosDto;
    if (obj?.tipo_documento === 'NIT') {
      return /^[A-Za-z0-9.\-\s]{4,30}$/.test(numeroDocumento);
    }
    // Para cédulas y demás documentos: alfanumérico sin puntos ni guiones (4-30 caracteres)
    return /^[A-Za-z0-9]{4,30}$/.test(numeroDocumento);
  }

  defaultMessage(args: ValidationArguments) {
    const obj = args.object as RegistrarDatosBancariosDto;
    if (obj?.tipo_documento === 'NIT') {
      return 'El NIT debe ser un valor válido y puede contener números, puntos o guiones (4-30 caracteres).';
    }
    return 'El número de documento debe ser alfanumérico sin puntos ni guiones (4-30 caracteres).';
  }
}

export class RegistrarDatosBancariosDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre del titular es obligatorio.' })
  @Length(3, 150, {
    message: 'El nombre del titular debe tener entre 3 y 150 caracteres.',
  })
  titular_nombre!: string;

  @IsString()
  @IsIn(TIPOS_DOCUMENTO, {
    message: 'Tipo de documento no válido (CC, CE, NIT, PP, PEP).',
  })
  tipo_documento!: TipoDocumentoBancario;

  @IsString()
  @IsNotEmpty({ message: 'El número de documento es obligatorio.' })
  @Validate(EsNumeroDocumentoValidoConstraint)
  numero_documento!: string;

  @IsString()
  @IsIn(BANCOS_COLOMBIA, {
    message: 'La entidad financiera seleccionada no es válida.',
  })
  banco!: BancoColombia;

  @IsString()
  @IsIn(TIPOS_CUENTA, {
    message: 'Tipo de cuenta no válido (Ahorros, Corriente, Deposito_Bajo_Monto).',
  })
  tipo_cuenta!: TipoCuentaBancaria;

  @IsOptional()
  @IsString()
  @ValidateIf((o) => Boolean(o.numero_cuenta && o.numero_cuenta.trim().length > 0))
  @Matches(/^[0-9]{5,20}$/, {
    message: 'El número de cuenta debe contener entre 5 y 20 dígitos numéricos.',
  })
  numero_cuenta?: string;

  @IsOptional()
  @IsString()
  confirmacion_cuenta?: string;

  @IsEmail({}, { message: 'El correo de notificación debe ser un email válido.' })
  @MaxLength(120, { message: 'El correo de notificación no puede superar los 120 caracteres.' })
  correo_notificacion!: string;
}
