import { SetMetadata } from '@nestjs/common';
import type { TipoAceptable } from '../../domain/documento.js';

export const REQUIERE_ACEPTACION_KEY = 'requiereAceptacion';

// La ruta exige haber aceptado la versión vigente de ese documento (RF-16), p. ej. 'biometria'.
export const RequiereAceptacion = (tipo: TipoAceptable) => SetMetadata(REQUIERE_ACEPTACION_KEY, tipo);
