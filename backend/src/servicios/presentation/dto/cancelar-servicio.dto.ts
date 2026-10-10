import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, IsPositive, ValidateIf, ValidateNested } from 'class-validator';

// Lo que el cliente VIO al confirmar la cancelación (HU29). El monto es un número mayor que 0 o `null` (tarifa sin
// definir); una tarifa de 0 no existe. Es lo único que viaja: el cliente nunca fija el cobro, solo dice qué vio.
export class CotizacionVistaDto {
  @IsBoolean({ message: 'La cotización no es válida' })
  aplicaCobro!: boolean;

  // Obligatorio: número > 0 o null. `undefined` no pasa (ValidateIf lo deja evaluar y IsNumber lo rechaza).
  @ValidateIf((o: CotizacionVistaDto) => o.monto !== null)
  @IsPositive({ message: 'La cotización no es válida' })
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'La cotización no es válida' })
  monto!: number | null;
}

// Cuerpo OPCIONAL de POST /servicios/:id/cancelar. Sin cuerpo = «no cotizó»: solo cancela si no hay cobro. El pipe global
// (whitelist + forbidNonWhitelisted) rechaza cualquier otro campo.
export class CancelarServicioDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => CotizacionVistaDto)
  cotizacion?: CotizacionVistaDto;
}
