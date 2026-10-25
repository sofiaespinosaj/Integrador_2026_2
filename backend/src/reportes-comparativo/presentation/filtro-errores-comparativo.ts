import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorComparativo } from '../application/errores-comparativo.js';

// HU19 · T34 — Filtro PROPIO de los controladores del reporte comparativo. El filtro global del proyecto reduce todo error a { statusCode, message, code? } y
// descartaría los datos extra (qué falta por auditar, cuánto esperar). Este filtro solo captura ErrorComparativo → { statusCode, message, code, ...extra }
// (+ Retry-After en el 429). Todo lo demás (validación 400, guards 401 y 403) sigue su camino hacia el filtro global.
@Catch(ErrorComparativo)
export class FiltroErroresComparativo implements ExceptionFilter {
  catch(error: ErrorComparativo, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const estado = error.getStatus();
    const cuerpo = error.getResponse() as { message: string; code: string; esperaSegundos?: unknown };

    if (error.code === 'DEMASIADAS_PETICIONES' && typeof cuerpo.esperaSegundos === 'number' && Number.isFinite(cuerpo.esperaSegundos)) {
      res.setHeader('Retry-After', String(cuerpo.esperaSegundos));
    }
    res.status(estado).json({ statusCode: estado, ...cuerpo });
  }
}
