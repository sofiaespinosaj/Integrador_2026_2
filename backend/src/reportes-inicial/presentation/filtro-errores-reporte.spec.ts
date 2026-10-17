import { ErrorReporte } from '../application/errores-reporte.js';
import { FiltroErroresReporte } from './filtro-errores-reporte.js';

// HU15 · T16a · RH15-50, RH15-55. Filtro PROPIO del controlador del reporte: el filtro global del proyecto reduce todo error a
// { statusCode, message, code? } y descartaría los datos extra (cuántos hallazgos faltan, cuánto esperar). Solo captura ErrorReporte.
function ejecutar(error: ErrorReporte) {
  const encabezados: Record<string, string> = {};
  let estado = 0;
  let cuerpo: unknown;
  const res = {
    setHeader: (k: string, v: string) => void (encabezados[k] = v),
    status: (s: number) => {
      estado = s;
      return { json: (c: unknown) => void (cuerpo = c) };
    },
  };
  new FiltroErroresReporte().catch(error, { switchToHttp: () => ({ getResponse: () => res }) } as never);
  return { estado, cuerpo, encabezados };
}

describe('FiltroErroresReporte', () => {
  it('responde con el estado HTTP del error y el cuerpo { statusCode, message, code }', () => {
    expect(ejecutar(new ErrorReporte('REPORTE_NO_ENCONTRADO'))).toEqual({
      estado: 404,
      cuerpo: { statusCode: 404, message: 'No encontramos este reporte', code: 'REPORTE_NO_ENCONTRADO' },
      encabezados: {},
    });
  });

  it('conserva los datos extra (cuántos hallazgos faltan por revisar)', () => {
    const r = ejecutar(new ErrorReporte('HALLAZGOS_SIN_REVISAR', { pendientes: 3 }));
    expect(r.estado).toBe(409);
    expect(r.cuerpo).toMatchObject({ statusCode: 409, code: 'HALLAZGOS_SIN_REVISAR', pendientes: 3 });
  });

  it('el 429 lleva el encabezado Retry-After con los segundos de espera', () => {
    const r = ejecutar(new ErrorReporte('DEMASIADAS_PETICIONES', { esperaSegundos: 17 }));
    expect(r.estado).toBe(429);
    expect(r.encabezados).toEqual({ 'Retry-After': '17' });
  });

  it('un 429 sin segundos válidos no inventa el encabezado', () => {
    for (const extra of [{}, { esperaSegundos: 'mucho' }, { esperaSegundos: Number.NaN }]) {
      expect(ejecutar(new ErrorReporte('DEMASIADAS_PETICIONES', extra)).encabezados).toEqual({});
    }
  });

  it('solo captura ErrorReporte (lo demás —validación 400, guards 401 y 403— sigue al filtro global)', () => {
    expect(Reflect.getMetadata('__filterCatchExceptions__', FiltroErroresReporte)).toEqual([ErrorReporte]);
  });

  it('un 503 nunca trae datos de la base', () => {
    const r = ejecutar(new ErrorReporte('NO_DISPONIBLE'));
    expect(r.estado).toBe(503);
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/select|H15|uuid/i);
  });
});
