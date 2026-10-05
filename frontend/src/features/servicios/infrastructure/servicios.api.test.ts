import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import * as serviciosApi from './servicios.api';
import type { CrearServicioReq, ServicioCreado } from '../domain/solicitud';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const REQ: CrearServicioReq = {
  id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
  tipoLavadoId: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca',
  vehiculoId: '11111111-1111-4111-8111-111111111111',
  direccion: 'Cra 23 # 45-12, torre 2',
  latitud: 5.0703,
  longitud: -75.5138,
  fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
  indicacionesAcceso: 'Llaves en portería',
};

describe('servicios.api', () => {
  beforeEach(() => vi.clearAllMocks());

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

  it('getReglas llama a GET /servicios/reglas y devuelve las reglas con la hora del servidor', async () => {
    const reglas = { ahoraUtc: '2026-10-06T19:10:00.000Z', utcOffsetMinutos: -300 };
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: reglas });

    expect(await serviciosApi.getReglas()).toEqual(reglas);
    expect(api.get).toHaveBeenCalledWith('/servicios/reglas');
  });

  describe('crearServicio', () => {
    const creado: ServicioCreado = {
      id: REQ.id,
      estado: 'solicitado',
      tipoLavado: { id: REQ.tipoLavadoId, nombre: 'Estándar' },
      precio: 45000,
      vehiculoId: REQ.vehiculoId,
      direccion: REQ.direccion,
      latitud: REQ.latitud,
      longitud: REQ.longitud,
      fechaHoraRecogida: REQ.fechaHoraRecogida,
      indicacionesAcceso: 'Llaves en portería',
      creadoAt: '2026-10-06T19:10:04.120Z',
    };

    it('llama a POST /servicios con exactamente los campos de la solicitud y devuelve el servicio', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado, status: 201 });

      expect(await serviciosApi.crearServicio(REQ)).toEqual(creado);
      expect(api.post).toHaveBeenCalledWith('/servicios', REQ);
    });

    it('el cuerpo NO lleva precio ni ningún campo extra, aunque se lo cuelen', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado, status: 200 });
      const conExtras = { ...REQ, precio: 1, monto: 1, estado: 'cancelado', clienteId: 'x', direccionEntrega: 'otra' } as CrearServicioReq;

      await serviciosApi.crearServicio(conExtras);
      const [, cuerpo] = (api.post as ReturnType<typeof vi.fn>).mock.calls[0] as [string, Record<string, unknown>];
      expect(Object.keys(cuerpo).sort()).toEqual(
        ['direccion', 'fechaHoraRecogida', 'id', 'indicacionesAcceso', 'latitud', 'longitud', 'tipoLavadoId', 'vehiculoId'],
      );
      for (const prohibido of ['precio', 'monto', 'estado', 'clienteId', 'direccionEntrega']) {
        expect(cuerpo).not.toHaveProperty(prohibido);
      }
    });

    it('sin indicaciones no envía el campo', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado });
      const { indicacionesAcceso: _omitida, ...sin } = REQ;

      await serviciosApi.crearServicio(sin);
      const [, cuerpo] = (api.post as ReturnType<typeof vi.fn>).mock.calls[0] as [string, Record<string, unknown>];
      expect(cuerpo).not.toHaveProperty('indicacionesAcceso');
    });

    it('el 200 del reintento idempotente se trata como éxito', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado, status: 200 });
      await expect(serviciosApi.crearServicio(REQ)).resolves.toEqual(creado);
    });

    it('un error del servidor se propaga tal cual (la pantalla decide)', async () => {
      const error = { response: { status: 409, data: { message: 'Ya tienes 3 solicitudes activas.' } } };
      (api.post as ReturnType<typeof vi.fn>).mockRejectedValueOnce(error);
      await expect(serviciosApi.crearServicio(REQ)).rejects.toBe(error);
    });
  });

  it('la API del módulo solo expone las funciones esperadas', () => {
    expect(Object.keys(serviciosApi).sort()).toEqual(['crearServicio', 'getCatalogo', 'getReglas', 'getVehiculosSeleccionables']);
  });
});
