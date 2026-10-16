import { BadRequestException, PayloadTooLargeException, type ArgumentsHost } from '@nestjs/common';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import { FiltroErroresInspeccion } from './filtro-errores-inspeccion.js';

// HU13 · T29. El filtro global del proyecto reduce todo error a { statusCode, message, code? } y descartaría los datos extra
// (los ángulos que faltan, la espera) además de dejar en inglés el 413 de multer. Este filtro, propio del controlador de
// inspecciones, arma el cuerpo completo SOLO para los errores de la inspección y deja pasar el resto al filtro global.
function ejecutar(excepcion: unknown) {
  const cabeceras: Record<string, string> = {};
  let estado = 0;
  let cuerpo: unknown;
  const res = {
    status(n: number) {
      estado = n;
      return res;
    },
    setHeader(nombre: string, valor: string) {
      cabeceras[nombre] = valor;
      return res;
    },
    json(c: unknown) {
      cuerpo = c;
      return res;
    },
  };
  const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  new FiltroErroresInspeccion().catch(excepcion as never, host);
  return { estado, cuerpo: cuerpo as Record<string, unknown>, cabeceras };
}

describe('FiltroErroresInspeccion', () => {
  it('un ErrorInspeccion sale como { statusCode, message, code }', () => {
    const r = ejecutar(new ErrorInspeccion('NO_ENCONTRADO'));
    expect(r.estado).toBe(404);
    expect(r.cuerpo).toEqual({ statusCode: 404, message: 'Servicio no encontrado', code: 'NO_ENCONTRADO' });
  });

  it('conserva los datos extra: los obligatorios que faltan', () => {
    const r = ejecutar(new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: ['trasera', 'tablero'] }));
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toEqual({ statusCode: 409, message: 'Faltan fotos obligatorias', code: 'FALTAN_OBLIGATORIOS', faltan: ['trasera', 'tablero'] });
  });

  it('el 429 lleva la espera en el cuerpo y en la cabecera Retry-After', () => {
    const r = ejecutar(new ErrorInspeccion('DEMASIADAS_SUBIDAS', { esperaSegundos: 12 }));
    expect(r.estado).toBe(429);
    expect(r.cuerpo.esperaSegundos).toBe(12);
    expect(r.cabeceras['Retry-After']).toBe('12');
  });

  it('las demás respuestas NO llevan Retry-After', () => {
    expect(ejecutar(new ErrorInspeccion('FOTO_NO_VIGENTE')).cabeceras).toEqual({});
  });

  it('el 413 de multer (archivo más grande que el límite) sale como FOTO_MUY_GRANDE, en español', () => {
    const r = ejecutar(new PayloadTooLargeException('File too large'));
    expect(r.estado).toBe(413);
    expect(r.cuerpo).toMatchObject({ statusCode: 413, code: 'FOTO_MUY_GRANDE', message: 'La foto pesa demasiado. Vuelve a tomarla.' });
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/File too large/);
  });

  it('todos los códigos del catálogo salen con su estado y su mensaje', () => {
    for (const code of ['PROHIBIDO', 'ESTADO_SERVICIO_INVALIDO', 'ANGULO_NO_VALIDO', 'FOTO_NO_ES_JPEG', 'FOTO_GIRADA', 'NO_DISPONIBLE'] as const) {
      const e = new ErrorInspeccion(code);
      const r = ejecutar(e);
      expect(r.estado).toBe(e.getStatus());
      expect(r.cuerpo.code).toBe(code);
      expect(typeof r.cuerpo.message).toBe('string');
    }
  });

  it('solo captura los errores de la inspección y el 413 de multer: un 400 de validación pasa al filtro global', () => {
    const capturados = Reflect.getMetadata('__filterCatchExceptions__', FiltroErroresInspeccion) as unknown[];
    expect(capturados).toEqual(expect.arrayContaining([ErrorInspeccion, PayloadTooLargeException]));
    expect(capturados).not.toContain(BadRequestException);
    expect(capturados).toHaveLength(2);
  });
});
