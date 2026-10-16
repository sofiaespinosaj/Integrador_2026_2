import { describe, expect, it } from 'vitest';
import { avanceDeVista } from './avance';
import type { AnguloVista, VistaInspeccion } from './tipos';

// HU13 · T53. El avance de la tarjeta cuenta solo los obligatorios confirmados (con o sin avisos) y refleja si está cerrada.
const angulo = (
  id: string,
  obligatorio: boolean,
  estado: AnguloVista['estado'],
): AnguloVista => ({
  id,
  etiqueta: id,
  instruccion: '',
  obligatorio,
  orientacion: 'cualquiera',
  silueta: 'frente',
  orden: 1,
  estado,
  fotoId: null,
  intento: null,
  aceptable: null,
  problemas: [],
  conAdvertencias: false,
});

const vista = (angulos: AnguloVista[], cerrada = false): VistaInspeccion => ({
  servicioId: 's1',
  iniciada: true,
  cerrada,
  version: 1,
  angulos,
  puedeCerrar: false,
  faltan: [],
});

describe('avanceDeVista', () => {
  it('cuenta los obligatorios confirmados y el total de obligatorios', () => {
    const v = vista([
      angulo('a', true, 'confirmada'),
      angulo('b', true, 'con_advertencia'),
      angulo('c', true, 'tomada'),
      angulo('d', true, 'pendiente'),
    ]);
    expect(avanceDeVista(v)).toEqual({
      confirmados: 2,
      total: 4,
      cerrada: false,
    });
  });

  it('los opcionales no cuentan, estén o no confirmados', () => {
    const v = vista([
      angulo('a', true, 'confirmada'),
      angulo('o1', false, 'confirmada'),
      angulo('o2', false, 'pendiente'),
    ]);
    expect(avanceDeVista(v)).toEqual({
      confirmados: 1,
      total: 1,
      cerrada: false,
    });
  });

  it('marca la inspección cerrada', () => {
    expect(
      avanceDeVista(vista([angulo('a', true, 'confirmada')], true))?.cerrada,
    ).toBe(true);
  });

  it('sin ángulos obligatorios (total 0) no hay avance: null, no «0/0»', () => {
    expect(avanceDeVista(vista([]))).toBeNull();
    expect(
      avanceDeVista(
        vista([
          angulo('o1', false, 'confirmada'),
          angulo('o2', false, 'pendiente'),
        ]),
      ),
    ).toBeNull();
    expect(avanceDeVista(vista([], true))).toBeNull();
  });

  it('sin vista, o con una vista rota, no hay avance (null) y no lanza', () => {
    expect(avanceDeVista(null)).toBeNull();
    expect(avanceDeVista(undefined)).toBeNull();
    expect(
      avanceDeVista({ cerrada: false } as unknown as VistaInspeccion),
    ).toBeNull();
  });
});
