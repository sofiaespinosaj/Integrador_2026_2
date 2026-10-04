import { describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import * as serviciosApi from './servicios.api';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('servicios.api', () => {
  it('getCatalogo llama a GET /servicios/catalogo y devuelve los tipos', async () => {
    const tipos = [{ id: 't1', nombre: 'Estándar', descripcion: null, precioBase: 45000 }];
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: tipos });

    expect(await serviciosApi.getCatalogo()).toEqual(tipos);
    expect(api.get).toHaveBeenCalledWith('/servicios/catalogo');
  });

  it('getVehiculosSeleccionables llama a GET /servicios/vehiculos y devuelve los vehículos', async () => {
    const vehiculos = [{ id: 'v1', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN', modelo: 2020, color: 'GRIS' }];
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: vehiculos });

    expect(await serviciosApi.getVehiculosSeleccionables()).toEqual(vehiculos);
    expect(api.get).toHaveBeenCalledWith('/servicios/vehiculos');
  });

  it('no existe una función para solicitar el servicio (eso es de la HU06)', () => {
    expect(Object.keys(serviciosApi).sort()).toEqual(['getCatalogo', 'getVehiculosSeleccionables']);
    expect(api.post).not.toHaveBeenCalled();
  });
});
