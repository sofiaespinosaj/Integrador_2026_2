import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

const MENSAJE_500 = 'Ocurrió un error inesperado. Intenta de nuevo';

// Toda respuesta de error tiene la forma { statusCode, message } (RNF-09). Solo si la excepción trae un `code`
// (HU28: el 403 de la política de servicio y el 409 de versión no vigente) el cuerpo lo lleva también; el resto de
// los errores conserva exactamente { statusCode, message }.
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const message = extraerMensaje(exception);
      const code = extraerCodigo(exception);
      const cotizacion = extraerCotizacion(exception);
      const cuerpo = code ? { statusCode, message, code, ...(cotizacion && { cotizacion }) } : { statusCode, message };
      res.status(statusCode).json(cuerpo);
      return;
    }

    // Sin cuerpo de la petición ni tokens en el log (RNF-04).
    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );
    res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: MENSAJE_500 });
  }
}

function extraerMensaje(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) return String(message[0]);
  if (typeof message === 'string') return message;
  return exception.message;
}

// HU29: el 409 CANCELACION_CAMBIO lleva la cotización nueva (un objeto) para que la app la muestre sin otra petición. Es el
// único campo extra que sale: solo con código y solo si es un objeto.
function extraerCotizacion(exception: HttpException): Record<string, unknown> | undefined {
  const body = exception.getResponse();
  if (typeof body === 'string') return undefined;
  const cotizacion = (body as { cotizacion?: unknown }).cotizacion;
  return typeof cotizacion === 'object' && cotizacion !== null && !Array.isArray(cotizacion)
    ? (cotizacion as Record<string, unknown>)
    : undefined;
}

// Código opcional para que la app distinga un error de otro con el mismo estado HTTP; solo si es un texto.
function extraerCodigo(exception: HttpException): string | undefined {
  const body = exception.getResponse();
  if (typeof body === 'string') return undefined;
  const code = (body as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}
