import { ArgumentsHost, Catch, ExceptionFilter, PayloadTooLargeException } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';

// HU13 · T29 — Filtro PROPIO del controlador de inspecciones. El filtro global del proyecto reduce todo error a
// { statusCode, message, code? } y descartaría los datos extra de la inspección (los ángulos que faltan, la espera), además de
// dejar en inglés el 413 de multer. Este filtro solo captura:
//  · ErrorInspeccion → { statusCode, message, code, ...extra } (+ Retry-After en el 429);
//  · PayloadTooLargeException (multer: la foto pesa más que el límite) → el mismo error FOTO_MUY_GRANDE, en español.
// Todo lo demás (validación 400, guards 401/403) sigue su camino hacia el filtro global.
@Catch(ErrorInspeccion, PayloadTooLargeException)
export class FiltroErroresInspeccion implements ExceptionFilter {
  catch(excepcion: ErrorInspeccion | PayloadTooLargeException, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const error = excepcion instanceof ErrorInspeccion ? excepcion : new ErrorInspeccion('FOTO_MUY_GRANDE');
    const estado = error.getStatus();
    const cuerpo = error.getResponse() as { message: string; code: string; esperaSegundos?: unknown };

    if (error.code === 'DEMASIADAS_SUBIDAS' && typeof cuerpo.esperaSegundos === 'number') {
      res.setHeader('Retry-After', String(cuerpo.esperaSegundos));
    }
    res.status(estado).json({ statusCode: estado, ...cuerpo });
  }
}
