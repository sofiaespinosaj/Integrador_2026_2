import { describe, expect, it } from 'vitest';
import { contarActivos, elegirServicioActivo, estadoBanner, textoVerActivos } from './servicioActivo';

const s = (id: string, estado: string, fechaHoraRecogida: string) => ({ id, estado, fechaHoraRecogida });

describe('servicio activo', () => {
  it('sin servicios: banner de bienvenida y ninguno elegido', () => {
    expect(elegirServicioActivo([])).toBeNull();
    expect(estadoBanner([])).toBe('bienvenida');
    expect(contarActivos([])).toBe(0);
  });

  it('solicitado cuenta como activo', () => {
    const lista = [s('a', 'solicitado', '2026-10-08T15:00:00Z')];
    expect(estadoBanner(lista)).toBe('servicioActivo');
    expect(elegirServicioActivo(lista)?.id).toBe('a');
  });

  it('finalizado y cancelado no cuentan', () => {
    const lista = [s('a', 'servicio_finalizado', '2026-10-01T15:00:00Z'), s('b', 'cancelado', '2026-10-02T15:00:00Z')];
    expect(estadoBanner(lista)).toBe('bienvenida');
    expect(elegirServicioActivo(lista)).toBeNull();
  });

  it('con varios activos elige el de recogida más próxima, ignorando los no activos', () => {
    const lista = [
      s('tarde', 'solicitado', '2026-10-09T10:00:00Z'),
      s('viejo-finalizado', 'servicio_finalizado', '2026-10-01T10:00:00Z'),
      s('temprano', 'conductor_asignado', '2026-10-08T09:00:00Z'),
    ];
    expect(elegirServicioActivo(lista)?.id).toBe('temprano');
    expect(contarActivos(lista)).toBe(2);
  });

  it('en un empate gana el primero de la lista', () => {
    const lista = [s('a', 'solicitado', '2026-10-08T09:00:00Z'), s('b', 'solicitado', '2026-10-08T09:00:00Z')];
    expect(elegirServicioActivo(lista)?.id).toBe('a');
  });

  it('compara bien instantes del mismo formato ISO en UTC', () => {
    const lista = [s('b', 'solicitado', '2026-10-08T14:30:00Z'), s('a', 'solicitado', '2026-10-08T09:05:00Z')];
    expect(elegirServicioActivo(lista)?.id).toBe('a');
  });

  it('no modifica la lista recibida', () => {
    const lista = [s('b', 'solicitado', '2026-10-09T00:00:00Z'), s('a', 'solicitado', '2026-10-08T00:00:00Z')];
    const copia = structuredClone(lista);
    elegirServicioActivo(lista);
    expect(lista).toEqual(copia);
  });

  it('«Ver los N servicios activos» solo con más de uno', () => {
    expect(textoVerActivos(0)).toBeNull();
    expect(textoVerActivos(1)).toBeNull();
    expect(textoVerActivos(3)).toBe('Ver los 3 servicios activos');
    expect(textoVerActivos(Number.NaN)).toBeNull();
  });
});
