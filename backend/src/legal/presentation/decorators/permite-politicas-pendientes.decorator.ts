import { SetMetadata } from '@nestjs/common';

export const PERMITE_POLITICAS_PENDIENTES_KEY = 'permitePoliticasPendientes';

// Rutas que se pueden usar con documentos pendientes de re-aceptar (RF-13).
export const PermitePoliticasPendientes = () => SetMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, true);
