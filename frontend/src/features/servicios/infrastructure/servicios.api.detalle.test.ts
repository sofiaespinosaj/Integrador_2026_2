import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import * as serviciosApi from './servicios.api';
import type { CambiosServicioReq, ServicioDetalle } from '../domain/detalle';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

// Cuerpo que devuelve el backend para la fila real capturada en T24 (contrato e2e del backend).
const REAL: ServicioDetalle = {
  id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
  estado: 'solicitado',
  tipoLavado: { id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'ea284f73-559e-4e84-9b32-32666d0a1d96', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
  indicacionesAcceso: 'En portería',
  creadoAt: '2026-10-05T01:24:32.250Z',
  acciones: { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null },
};

const respuesta = (data: unknown) => ({ data, status: 200 });
const cuerpoDe = (mock: unknown) => (mock as ReturnType<typeof vi.fn>).mock.calls[0][1] as Record<string, unknown>;

describe('servicios.api · mis servicios', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('listarServicios', () => {
    it.each(['activos', 'historial'] as const)('GET /servicios con el filtro %s', async (filtro) => {
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta([REAL]));
      expect(await serviciosApi.listarServicios(filtro)).toEqual([REAL]);
      expect(api.get).toHaveBeenCalledWith('/servicios', { params: { estado: filtro } });
    });
  });

  describe('getServicio', () => {
    it('GET /servicios/:id y devuelve el detalle con las acciones del backend', async () => {
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      expect(await serviciosApi.getServicio(REAL.id)).toEqual(REAL);
      expect(api.get).toHaveBeenCalledWith(`/servicios/${REAL.id}`);
    });

    it('contrato: claves exactas, precio numérico, fechas ISO y acciones completas', async () => {
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      const s = await serviciosApi.getServicio(REAL.id);
      expect(Object.keys(s).sort()).toEqual(
        ['acciones', 'creadoAt', 'direccion', 'estado', 'fechaHoraRecogida', 'id', 'indicacionesAcceso', 'precio', 'tipoLavado', 'vehiculo'],
      );
      expect(Object.keys(s.acciones).sort()).toEqual(['motivoNoCancelar', 'motivoNoEditar', 'puedeCancelar', 'puedeEditar']);
      expect(Object.keys(s.vehiculo).sort()).toEqual(['id', 'linea', 'marca', 'placa']);
      expect(typeof s.precio).toBe('number');
      expect(new Date(s.fechaHoraRecogida).toISOString()).toBe(s.fechaHoraRecogida);
      expect(new Date(s.creadoAt).toISOString()).toBe(s.creadoAt);
    });

    it('un identificador raro se codifica en la ruta', async () => {
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      await serviciosApi.getServicio('a/b?c');
      expect(api.get).toHaveBeenCalledWith('/servicios/a%2Fb%3Fc');
    });
  });

  describe('actualizarServicio', () => {
    it('PATCH /servicios/:id con solo lo que cambió', async () => {
      (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      const cambios: CambiosServicioReq = { indicacionesAcceso: 'Timbre 2' };
      expect(await serviciosApi.actualizarServicio(REAL.id, cambios)).toEqual(REAL);
      expect(api.patch).toHaveBeenCalledWith(`/servicios/${REAL.id}`, { indicacionesAcceso: 'Timbre 2' });
    });

    it('la dirección viaja con sus coordenadas, y la hora, si cambió', async () => {
      (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      await serviciosApi.actualizarServicio(REAL.id, {
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
        fechaHoraRecogida: '2026-10-09T13:00:00.000Z',
      });
      expect(cuerpoDe(api.patch)).toEqual({
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
        fechaHoraRecogida: '2026-10-09T13:00:00.000Z',
      });
    });

    it('un texto vacío en las indicaciones se envía (así se borran)', async () => {
      (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      await serviciosApi.actualizarServicio(REAL.id, { indicacionesAcceso: '' });
      expect(cuerpoDe(api.patch)).toEqual({ indicacionesAcceso: '' });
    });

    it('nunca envía precio, estado, vehículo ni tipo de lavado, aunque se los cuelen', async () => {
      (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(REAL));
      const conExtras = {
        indicacionesAcceso: 'x',
        precio: 1,
        estado: 'cancelado',
        vehiculoId: 'v',
        tipoLavadoId: 't',
        clienteId: 'c',
        acciones: { puedeEditar: true },
      } as CambiosServicioReq;
      await serviciosApi.actualizarServicio(REAL.id, conExtras);
      const cuerpo = cuerpoDe(api.patch);
      expect(Object.keys(cuerpo)).toEqual(['indicacionesAcceso']);
      for (const prohibido of ['precio', 'estado', 'vehiculoId', 'tipoLavadoId', 'clienteId', 'acciones']) {
        expect(cuerpo).not.toHaveProperty(prohibido);
      }
    });

    it('un error del servidor (409) se propaga para que la pantalla lo muestre', async () => {
      const error = { response: { status: 409, data: { message: 'Este servicio ya no se puede editar' } } };
      (api.patch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(error);
      await expect(serviciosApi.actualizarServicio(REAL.id, { indicacionesAcceso: 'x' })).rejects.toBe(error);
    });
  });

  describe('cancelarServicio', () => {
    it('POST /servicios/:id/cancelar sin cuerpo y devuelve el detalle cancelado', async () => {
      const cancelado = {
        ...REAL,
        estado: 'cancelado',
        acciones: { puedeEditar: false, motivoNoEditar: 'Este servicio ya no se puede editar', puedeCancelar: false, motivoNoCancelar: 'Este servicio ya no se puede cancelar desde la app' },
      };
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(cancelado));
      expect(await serviciosApi.cancelarServicio(REAL.id)).toEqual(cancelado);
      expect(api.post).toHaveBeenCalledWith(`/servicios/${REAL.id}/cancelar`);
    });

    it('con lo visto envía SOLO { cotizacion: { aplicaCobro, monto } } y devuelve la cancelación', async () => {
      const cancelado = { ...REAL, estado: 'cancelado', cancelacion: { aplicoCobro: true, monto: null } };
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(cancelado));
      const visto = {
        estadoPermiteCancelar: true,
        aplicaCobro: true,
        monto: null,
        minutosRestantes: 60,
        horaVencida: false,
        limiteSinCobro: '2026-10-12T20:45:00.000Z',
        conductorAsignado: true,
        ahora: '2026-10-12T19:45:00.000Z',
      };
      expect(await serviciosApi.cancelarServicio(REAL.id, visto)).toEqual(cancelado);
      expect(api.post).toHaveBeenCalledWith(`/servicios/${REAL.id}/cancelar`, { cotizacion: { aplicaCobro: true, monto: null } });
    });

    it('el 409 del plazo se propaga', async () => {
      const error = { response: { status: 409, data: { message: 'No es posible cancelar sin penalización o cargo según la política del servicio' } } };
      (api.post as ReturnType<typeof vi.fn>).mockRejectedValueOnce(error);
      await expect(serviciosApi.cancelarServicio(REAL.id)).rejects.toBe(error);
    });
  });

  describe('cotizarCancelacion', () => {
    it('GET /servicios/:id/cancelacion y devuelve la cotización', async () => {
      const cotizacion = { estadoPermiteCancelar: true, aplicaCobro: false, monto: null, minutosRestantes: 300, horaVencida: false, limiteSinCobro: '2026-10-12T20:45:00.000Z', conductorAsignado: false, ahora: '2026-10-12T15:45:00.000Z' };
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta(cotizacion));
      expect(await serviciosApi.cotizarCancelacion(REAL.id)).toEqual(cotizacion);
      expect(api.get).toHaveBeenCalledWith(`/servicios/${REAL.id}/cancelacion`);
    });

    it('una respuesta que no es una cotización falla (nunca se pinta a medias)', async () => {
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce(respuesta({ algo: 1 }));
      await expect(serviciosApi.cotizarCancelacion(REAL.id)).rejects.toThrow();
    });

    it('el 404 se propaga', async () => {
      const error = { response: { status: 404 } };
      (api.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(error);
      await expect(serviciosApi.cotizarCancelacion(REAL.id)).rejects.toBe(error);
    });
  });
});
