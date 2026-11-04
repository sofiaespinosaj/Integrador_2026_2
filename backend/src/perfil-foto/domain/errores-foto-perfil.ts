import { HttpException } from '@nestjs/common';

// HU44 · T-04 — Errores de la foto de perfil. Cuerpo: `{ message, code }` con el código estable en `code` (convención del proyecto)
// y el mensaje en español. Nunca el texto crudo de Storage o de la base, ni rutas.
export const ERRORES_FOTO_PERFIL = {
  PROHIBIDO: { estado: 403, mensaje: 'No tienes permiso para esta operación' },
  // HU44 · RF-15 — el conductor puede cambiar su foto, pero nunca quedarse sin ella.
  CONDUCTOR_NO_PUEDE_QUITAR: { estado: 403, mensaje: 'Como conductor no puedes quitar tu foto de perfil. Puedes cambiarla por otra' },
  NO_ENCONTRADO: { estado: 404, mensaje: 'No encontrado' },
  FALTA_ARCHIVO: { estado: 400, mensaje: 'Falta la foto' },
  FOTO_NO_ES_JPEG: { estado: 400, mensaje: 'La foto debe ser una imagen JPEG' },
  FOTO_MUY_GRANDE: { estado: 413, mensaje: 'La foto es muy pesada. Elige otra o vuelve a tomarla' },
  FOTO_GIRADA: { estado: 422, mensaje: 'La foto está girada. Vuelve a tomarla' },
  FOTO_FUERA_DE_LIMITES: { estado: 422, mensaje: 'El tamaño de la foto no es válido. Elige otra' },
  FOTO_ILEGIBLE: { estado: 422, mensaje: 'La foto no se pudo leer. Prueba con otra' },
  DEMASIADAS_OPERACIONES: { estado: 429, mensaje: 'Hiciste muchos cambios de foto. Intenta de nuevo más tarde' },
  DEMASIADAS_CONSULTAS: { estado: 429, mensaje: 'Demasiadas consultas seguidas. Espera unos segundos e inténtalo de nuevo' },
  ALMACENAMIENTO_NO_DISPONIBLE: { estado: 503, mensaje: 'No pudimos guardar tu foto. Inténtalo de nuevo' },
} as const;

export type CodigoErrorFotoPerfil = keyof typeof ERRORES_FOTO_PERFIL;

export class ErrorFotoPerfil extends HttpException {
  constructor(
    readonly code: CodigoErrorFotoPerfil,
    extra: Record<string, unknown> = {},
  ) {
    const { estado, mensaje } = ERRORES_FOTO_PERFIL[code];
    // El extra va primero para que NO pueda pisar el mensaje ni el código.
    super({ ...extra, message: mensaje, code }, estado);
  }
}
