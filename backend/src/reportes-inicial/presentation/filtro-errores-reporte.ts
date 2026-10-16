import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorReporte } from '../application/errores-reporte.js';

// HU15 · T16a — Filtro PROPIO de los controladores del reporte. El filtro global del proyecto reduce todo error a { statusCode, message, code? } y
// descartaría los datos extra del reporte (cuántos hallazgos faltan por revisar, cuánto esperar). Este filtro solo captura ErrorReporte →
// { statusCode, message, code, ...extra } (+ Retry-After en el 429). Todo lo demás (validación 400, guards 401 y 403) sigue su camino hacia el filtro
// global.
@Catch(ErrorReporte)
export class FiltroErroresReporte implements ExceptionFilter {
  catch(error: ErrorReporte, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const estado = error.getStatus();
    const cuerpo = error.getResponse() as { message: string; code: string; esperaSegundos?: unknown };

    if (error.code === 'DEMASIADAS_PETICIONES' && typeof cuerpo.esperaSegundos === 'number' && Number.isFinite(cuerpo.esperaSegundos)) {
      res.setHeader('Retry-After', String(cuerpo.esperaSegundos));
    }
    res.status(estado).json({ statusCode: estado, ...cuerpo });
  }
}
