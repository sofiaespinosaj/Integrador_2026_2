import { describe, expect, it, vi } from 'vitest';
import { MAX_PAGINAS_EXPORTACION, obtenerTodosLosRegistros } from './admin.api';

describe('obtenerTodosLosRegistros', () => {
  it('retorna los registros de una sola página cuando total <= batchSize sin solicitar página 2', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      items: [{ id: 1 }, { id: 2 }, { id: 3 }],
      total: 3,
    });

    const resultado = await obtenerTodosLosRegistros(fetcher, 10);

    expect(resultado).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(1, 10);
  });

  it('acumula los registros de múltiples páginas hasta alcanzar el total', async () => {
    const lote1 = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
    const lote2 = Array.from({ length: 50 }, (_, i) => ({ id: i + 101 }));

    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({ items: lote1, total: 150 })
      .mockResolvedValueOnce({ items: lote2, total: 150 });

    const resultado = await obtenerTodosLosRegistros(fetcher, 100);

    expect(resultado).toHaveLength(150);
    expect(resultado[0]).toEqual({ id: 1 });
    expect(resultado[149]).toEqual({ id: 150 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenNthCalledWith(1, 1, 100);
    expect(fetcher).toHaveBeenNthCalledWith(2, 2, 100);
  });

  it('retorna un arreglo vacío si el servidor responde con 0 registros', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
    });

    const resultado = await obtenerTodosLosRegistros(fetcher, 50);

    expect(resultado).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(1, 50);
  });

  it('se detiene si una página subsecuente retorna items vacíos para evitar bucles infinitos', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({ items: [{ id: 1 }, { id: 2 }], total: 10 })
      .mockResolvedValueOnce({ items: [], total: 10 });

    const resultado = await obtenerTodosLosRegistros(fetcher, 2);

    expect(resultado).toEqual([{ id: 1 }, { id: 2 }]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('respeta la cota de seguridad maxPaginas para prevenir sobrecarga de memoria', async () => {
    const lote = [{ id: 1 }];
    const fetcher = vi.fn().mockResolvedValue({ items: lote, total: 9999 });

    const resultado = await obtenerTodosLosRegistros(fetcher, 1, 4);

    expect(resultado).toHaveLength(4);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher).toHaveBeenLastCalledWith(4, 1);
  });

  it('exporta el límite de seguridad MAX_PAGINAS_EXPORTACION con un valor prudente (50)', () => {
    expect(MAX_PAGINAS_EXPORTACION).toBe(50);
  });
});

