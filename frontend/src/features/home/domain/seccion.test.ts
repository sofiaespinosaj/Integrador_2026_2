import { describe, expect, it } from 'vitest';
import { reducirSeccion, seccionInicial, type EstadoSeccion } from './seccion';

describe('reducirSeccion', () => {
  it('arranca cargando y sin datos', () => {
    expect(seccionInicial<number[]>()).toEqual({ fase: 'cargando', datos: null, error: null });
  });

  it('éxito: listo con los datos', () => {
    expect(reducirSeccion(seccionInicial<number[]>(), { tipo: 'exito', datos: [1] })).toEqual({ fase: 'listo', datos: [1], error: null });
  });

  it('un fallo sin datos previos es un error con su mensaje', () => {
    expect(reducirSeccion(seccionInicial<number[]>(), { tipo: 'fallo', mensaje: 'Sin conexión' })).toEqual({
      fase: 'error',
      datos: null,
      error: 'Sin conexión',
    });
  });

  it('reintentar tras un error vuelve a cargando', () => {
    const conError: EstadoSeccion<number[]> = { fase: 'error', datos: null, error: 'x' };
    expect(reducirSeccion(conError, { tipo: 'cargar' })).toEqual({ fase: 'cargando', datos: null, error: null });
  });

  it('con datos previos, recargar no vuelve al esqueleto (sin parpadeo)', () => {
    const listo: EstadoSeccion<number[]> = { fase: 'listo', datos: [1], error: null };
    expect(reducirSeccion(listo, { tipo: 'cargar' })).toEqual(listo);
  });

  it('con datos previos, un fallo no los borra ni bloquea la pantalla', () => {
    const listo: EstadoSeccion<number[]> = { fase: 'listo', datos: [1], error: null };
    expect(reducirSeccion(listo, { tipo: 'fallo', mensaje: 'Sin conexión' })).toEqual({
      fase: 'listo',
      datos: [1],
      error: 'Sin conexión',
    });
  });

  it('un éxito posterior limpia el aviso de error', () => {
    const conAviso: EstadoSeccion<number[]> = { fase: 'listo', datos: [1], error: 'x' };
    expect(reducirSeccion(conAviso, { tipo: 'exito', datos: [2] }).error).toBeNull();
  });

  it('una lista vacía sigue siendo «listo» (el vacío lo pinta la sección)', () => {
    expect(reducirSeccion(seccionInicial<number[]>(), { tipo: 'exito', datos: [] }).fase).toBe('listo');
  });
});
