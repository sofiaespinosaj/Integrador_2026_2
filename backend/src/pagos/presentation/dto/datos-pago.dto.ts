import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { DatosPago } from '../../application/iniciar-pago.service.js';
import type { TipoDocumentoPSE, TipoPersonaPSE } from '../../infrastructure/megapagos.client.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// Datos del pago (HU21). Son los mismos al agendar (POST /servicios/con-pago, campo `pago`) y al reintentar
// (POST /pagos/servicio/:id/reintentar). Las reglas son las de Megapagos y coinciden con validarDatosPagadorPSE de la app.
// Lo que no venga se toma del perfil del cliente; si tampoco está ahí, el caso de uso responde 400 (nunca se inventa).
export class DatosPagoDto implements DatosPago {
  @IsIn(['pse', 'breb'], { message: 'El método de pago debe ser "pse" o "breb"' })
  metodoPago!: 'pse' | 'breb';

  @IsOptional()
  @Matches(/^\d{1,10}$/, { message: 'El banco seleccionado no es válido' })
  bancoCodigo?: string;

  @IsOptional()
  @IsIn(['person', 'company'], { message: 'El tipo de persona debe ser "person" o "company"' })
  personType?: TipoPersonaPSE;

  @IsOptional()
  @IsIn(['CedulaDeCiudadania', 'TarjetaDeIdentidad', 'Pasaporte', 'NIT'], {
    message: 'El tipo de documento debe ser CedulaDeCiudadania, TarjetaDeIdentidad, Pasaporte o NIT',
  })
  documentType?: TipoDocumentoPSE;

  @IsOptional()
  @Transform(recortar)
  @Matches(/^\d{5,15}$/, { message: 'El número de documento debe tener entre 5 y 15 dígitos' })
  numeroDocumento?: string;

  @IsOptional()
  @Transform(recortar)
  @MaxLength(60, { message: 'El nombre del titular admite máximo 60 caracteres' })
  @Matches(/^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ ]+$/, { message: 'El nombre del titular solo debe contener letras y espacios' })
  fullname?: string;

  @IsOptional()
  @Transform(recortar)
  @MaxLength(120, { message: 'El correo electrónico admite máximo 120 caracteres' })
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  email?: string;

  @IsOptional()
  @Transform(recortar)
  @Matches(/^\d{10}$/, { message: 'El celular debe tener 10 dígitos' })
  telefono?: string;

  @IsOptional()
  @Transform(recortar)
  @MaxLength(60, { message: 'La dirección de facturación admite máximo 60 caracteres' })
  @IsString({ message: 'La dirección de facturación no es válida' })
  address?: string;
}
