import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import type { TipoDocumentoPSE, TipoPersonaPSE } from '../../infrastructure/megapagos.client.js';

export class ReintentarPagoDto {
  @IsNotEmpty({ message: 'El método de pago es obligatorio' })
  @IsIn(['pse', 'breb'], { message: 'El método de pago debe ser "pse" o "breb"' })
  metodoPago!: 'pse' | 'breb';

  @IsOptional()
  @IsString({ message: 'El código de banco no es válido' })
  bancoCodigo?: string;

  @IsOptional()
  @IsIn(['0', '1'], { message: 'El tipo de cliente debe ser "0" (Natural) o "1" (Jurídica)' })
  tipoCliente?: '0' | '1';

  @IsOptional()
  @IsIn(['person', 'company'], { message: 'El tipo de persona debe ser "person" o "company"' })
  personType?: TipoPersonaPSE;

  @IsOptional()
  @IsString({ message: 'El tipo de documento no es válido' })
  tipoDocumento?: string;

  @IsOptional()
  @IsIn(['CedulaDeCiudadania', 'TarjetaDeIdentidad', 'Pasaporte', 'NIT'], {
    message: 'El tipo de documento debe ser CedulaDeCiudadania, TarjetaDeIdentidad, Pasaporte o NIT',
  })
  documentType?: TipoDocumentoPSE;

  @IsOptional()
  @IsString({ message: 'El número de documento no es válido' })
  numeroDocumento?: string;

  @IsOptional()
  @IsString({ message: 'El nombre completo no es válido' })
  fullname?: string;

  @IsOptional()
  @IsString({ message: 'Los nombres no son válidos' })
  nombres?: string;

  @IsOptional()
  @IsString({ message: 'Los apellidos no son válidos' })
  apellidos?: string;

  @IsOptional()
  @IsString({ message: 'El correo electrónico no es válido' })
  email?: string;

  @IsOptional()
  @IsString({ message: 'El teléfono no es válido' })
  telefono?: string;

  @IsOptional()
  @IsString({ message: 'La dirección no es válida' })
  address?: string;

  @IsOptional()
  @IsString({ message: 'La URL de retorno no es válida' })
  urlRetorno?: string;
}

