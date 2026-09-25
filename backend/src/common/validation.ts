import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';

// whitelist + forbidNonWhitelisted: no se puede colar `role` ni `app_metadata` en el cuerpo (RNF-07).
export function crearValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => new BadRequestException(primerMensaje(errors)),
  });
}

// Devuelve solo el primer mensaje, en español.
function primerMensaje(errors: ValidationError[]): string {
  for (const error of errors) {
    const constraints = error.constraints ?? {};
    if (constraints.whitelistValidation) {
      return `El campo "${error.property}" no está permitido`;
    }
    const [first] = Object.values(constraints);
    if (first) return first;
    const nested = primerMensaje(error.children ?? []);
    if (nested) return nested;
  }
  return 'Datos inválidos';
}
