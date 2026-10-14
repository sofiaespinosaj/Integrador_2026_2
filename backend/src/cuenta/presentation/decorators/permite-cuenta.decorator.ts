import { SetMetadata } from '@nestjs/common';
import type { EstadoCuenta } from '../../domain/estado-cuenta.js';

export const PERMITE_CUENTA_KEY = 'permiteCuenta';
export const EXIGE_REACEPTACION_KEY = 'exigeReaceptacionBiometrica';

// Estados ADICIONALES a `activa` con los que la ruta responde (design.md §4.2). Sin el decorador, una cuenta
// `desactivada` recibe 403 CUENTA_DESACTIVADA y una `eliminando` recibe 409 ELIMINACION_EN_CURSO.
export const PermiteCuenta = (...estados: EstadoCuenta[]) => SetMetadata(PERMITE_CUENTA_KEY, estados);

// Con la cuenta `desactivada`, la ruta (verificación de identidad con Didit) exige antes la nueva aceptación de la
// autorización biométrica (RF-74): sin ella, 403 REACEPTACION_BIOMETRICA_PENDIENTE.
export const ExigeReaceptacionBiometrica = () => SetMetadata(EXIGE_REACEPTACION_KEY, true);
