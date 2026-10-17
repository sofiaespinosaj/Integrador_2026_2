import { ERRORES_REPORTE, ErrorReporte, traducirErrorBase } from './errores-reporte.js';

// HU15 · T08 · RH15-50, RH15-55. Errores del reporte: cuerpo { message, code, ...extra } con el mensaje en español y el código estable. Nunca un
// 500 por un fallo conocido de la base, y nunca el texto crudo de la base en la respuesta.
const cuerpo = (e: ErrorReporte) => e.getResponse() as Record<string, unknown>;

describe('ErrorReporte', () => {
  it('lleva el estado HTTP, el mensaje en español y el código estable', () => {
    const e = new ErrorReporte('REPORTE_NO_ENCONTRADO');
    expect(e.getStatus()).toBe(404);
    expect(cuerpo(e)).toEqual({ message: 'No encontramos este reporte', code: 'REPORTE_NO_ENCONTRADO' });
  });

  it('el extra va en el cuerpo pero NO puede pisar el mensaje ni el código', () => {
    const e = new ErrorReporte('HALLAZGOS_SIN_REVISAR', { pendientes: 2, message: 'otro', code: 'OTRO' });
    expect(cuerpo(e)).toMatchObject({ pendientes: 2, code: 'HALLAZGOS_SIN_REVISAR', message: ERRORES_REPORTE.HALLAZGOS_SIN_REVISAR.mensaje });
  });

  it('la tabla de códigos HTTP sigue la regla única: 404 ajeno, 403 rol, 409 estado, 400 datos', () => {
    const estado = (c: keyof typeof ERRORES_REPORTE) => ERRORES_REPORTE[c].estado;
    expect([estado('NO_ENCONTRADO'), estado('REPORTE_NO_ENCONTRADO')]).toEqual([404, 404]);
    expect(estado('PROHIBIDO')).toBe(403);
    for (const c of ['ESTADO_SERVICIO_INVALIDO', 'INSPECCION_SIN_CERRAR', 'REPORTE_GENERANDO', 'REPORTE_NO_ADMITE_CAMBIOS', 'HALLAZGOS_SIN_REVISAR'] as const) {
      expect(estado(c), c).toBe(409);
    }
    for (const c of ['DISCREPANCIA_SIN_DETALLE', 'FOTO_NO_CORRESPONDE', 'DATOS_INVALIDOS'] as const) expect(estado(c), c).toBe(400);
    expect(estado('DEMASIADAS_PETICIONES')).toBe(429);
    expect(estado('NO_DISPONIBLE')).toBe(503);
  });

  it('ningún mensaje trae SQL, ids, rutas ni códigos técnicos', () => {
    for (const [codigo, { mensaje }] of Object.entries(ERRORES_REPORTE)) {
      expect(mensaje, codigo).not.toMatch(/select |insert |update |uuid|H15\d\d|ES\d{3}|public\.|\/|undefined|null|NaN/i);
      expect(mensaje.length, codigo).toBeGreaterThan(8);
    }
  });
});

describe('traducirErrorBase · SQLSTATE de las migraciones → ErrorReporte', () => {
  const de = (code: string, extra: Record<string, unknown> = {}) => traducirErrorBase({ code, message: 'texto crudo de la base', ...extra });

  it.each([
    ['H1507', 'INSPECCION_SIN_CERRAR'],
    ['H1501', 'REPORTE_NO_ADMITE_CAMBIOS'],
    ['H1502', 'REPORTE_NO_ADMITE_CAMBIOS'],
    ['H1503', 'REPORTE_NO_ADMITE_CAMBIOS'],
    ['H1504', 'REPORTE_NO_ADMITE_CAMBIOS'],
    ['H1505', 'DISCREPANCIA_SIN_DETALLE'],
    ['H1506', 'HALLAZGOS_SIN_REVISAR'],
    ['H1508', 'REPORTE_NO_ENCONTRADO'],
    ['H1509', 'FOTO_NO_CORRESPONDE'],
    ['23514', 'DATOS_INVALIDOS'],
    ['23503', 'DATOS_INVALIDOS'],
    ['22P02', 'REPORTE_NO_ENCONTRADO'],
  ])('%s → %s', (sqlstate, esperado) => {
    expect(de(sqlstate).code).toBe(esperado);
  });

  it('H1506 trae cuántos hallazgos quedan sin revisar (del hint), solo si es un entero', () => {
    expect(cuerpo(de('H1506', { hint: '3' })).pendientes).toBe(3);
    expect(cuerpo(de('H1506', { hint: 'abc' }))).not.toHaveProperty('pendientes');
    expect(cuerpo(de('H1506', { hint: '-1' }))).not.toHaveProperty('pendientes');
    expect(cuerpo(de('H1506'))).not.toHaveProperty('pendientes');
  });

  it('un ErrorReporte ya traducido pasa tal cual', () => {
    const original = new ErrorReporte('PROHIBIDO');
    expect(traducirErrorBase(original)).toBe(original);
  });

  it.each([[null], [undefined], ['texto'], [42], [{}], [{ code: 'XX000' }], [{ code: 42 }]])('un error desconocido (%j) → 503 genérico, nunca 500', (raro) => {
    const e = traducirErrorBase(raro);
    expect(e.code).toBe('NO_DISPONIBLE');
    expect(e.getStatus()).toBe(503);
  });

  it('el texto crudo de la base NUNCA llega al cuerpo', () => {
    const e = de('H1503', { message: 'select * from reportes where id = 123e4567', details: 'ruta secreta/archivo.jpg', hint: 'x' });
    expect(JSON.stringify(e.getResponse())).not.toMatch(/select|123e4567|secreta|archivo/);
  });
});
