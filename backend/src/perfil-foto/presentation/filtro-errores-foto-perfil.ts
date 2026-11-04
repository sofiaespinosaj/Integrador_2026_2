import { ArgumentsHost, Catch, ExceptionFilter, PayloadTooLargeException } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';

// HU44 · T-07 — Filtro PROPIO del controlador de la foto de perfil (mismo patrón que el de inspecciones, HU13). El filtro global reduce
// todo error a { statusCode, message, code? } y descartaría `esperaSegundos`, además de dejar en inglés el 413 de multer. Solo captura:
//  · ErrorFotoPerfil → { statusCode, message, code, ...extra } (+ Retry-After en los 429);
//  · PayloadTooLargeException (multer: la foto pesa más que el límite) → FOTO_MUY_GRANDE, en español.
// Todo lo demás (400 de multer por campos no permitidos, guards 401/403) sigue su camino hacia el filtro global.
@Catch(ErrorFotoPerfil, PayloadTooLargeException)
export class FiltroErroresFotoPerfil implements ExceptionFilter {
  catch(excepcion: ErrorFotoPerfil | PayloadTooLargeException, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const error = excepcion instanceof ErrorFotoPerfil ? excepcion : new ErrorFotoPerfil('FOTO_MUY_GRANDE');
    const estado = error.getStatus();
    const cuerpo = error.getResponse() as { message: string; code: string; esperaSegundos?: unknown };

    if ((error.code === 'DEMASIADAS_OPERACIONES' || error.code === 'DEMASIADAS_CONSULTAS') && typeof cuerpo.esperaSegundos === 'number') {
      res.setHeader('Retry-After', String(cuerpo.esperaSegundos));
    }
    res.status(estado).json({ statusCode: estado, ...cuerpo });
  }
}
