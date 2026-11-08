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
      // lavaderoId es opcional: el whitelist controla los campos prohibidos, no el conteo exacto
      for (const prohibido of ['precio', 'monto', 'estado', 'clienteId', 'direccionEntrega']) {
        expect(cuerpo).not.toHaveProperty(prohibido);
      }
    });

    it('con lavaderoId lo incluye en el cuerpo del POST', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado });
      const conLavadero: CrearServicioReq = { ...REQ, lavaderoId: 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d' };

      await serviciosApi.crearServicio(conLavadero);
      const [, cuerpo] = (api.post as ReturnType<typeof vi.fn>).mock.calls[0] as [string, Record<string, unknown>];
      expect(cuerpo).toHaveProperty('lavaderoId', 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d');
    });

    it('sin lavaderoId NO incluye la clave en el cuerpo del POST', async () => {
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: creado });
      // REQ no tiene lavaderoId
      await serviciosApi.crearServicio(REQ);
      const [, cuerpo] = (api.post as ReturnType<typeof vi.fn>).mock.calls[0] as [string, Record<string, unknown>];
      expect(cuerpo).not.toHaveProperty('lavaderoId');
    });

    it('contrato: el cuerpo real que devuelve el backend (fila real de la base) llega con claves exactas, precio numérico y fechas ISO', async () => {
      // Es lo que responde POST /servicios para la fila real capturada en el contrato e2e del backend (T24).
      const real = {
        id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
        estado: 'solicitado',
        tipoLavado: { id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503', nombre: 'Lavado Premium' },
        precio: 60000,
        vehiculoId: 'ea284f73-559e-4e84-9b32-32666d0a1d96',
        direccion: 'cra 5 # 8 -22',
        latitud: 5.07720658914041,
        longitud: -75.5255410368985,
        fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
        indicacionesAcceso: 'En portería',
        creadoAt: '2026-10-05T01:24:32.250Z',
      };
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: real, status: 201 });

      const servicio = await serviciosApi.crearServicio(REQ);
      expect(Object.keys(servicio).sort()).toEqual(
        ['creadoAt', 'direccion', 'estado', 'fechaHoraRecogida', 'id', 'indicacionesAcceso', 'latitud', 'longitud', 'precio', 'tipoLavado', 'vehiculoId'],
      );
      expect(typeof servicio.precio).toBe('number');
      expect(new Date(servicio.fechaHoraRecogida).toISOString()).toBe(servicio.fechaHoraRecogida);
      expect(new Date(servicio.creadoAt).toISOString()).toBe(servicio.creadoAt);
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

  it('getTrackingServicio consulta GET /servicios/:id/tracking', async () => {
    const mockTracking = { servicioId: 'srv-1', estado: 'en_camino_recogida' };
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockTracking });

    const res = await serviciosApi.getTrackingServicio('srv-1');
    expect(api.get).toHaveBeenCalledWith('/servicios/srv-1/tracking');
    expect(res).toEqual(mockTracking);
  });

  describe('HU42: Funciones de devolución por cancelación', () => {
    it('cotizarDevolucion consulta GET /servicios/:id/cotizar-devolucion', async () => {
      const mockCotizacion = { servicioId: 'srv-1', montoADevolver: 42500 };
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockCotizacion });

      const res = await serviciosApi.cotizarDevolucion('srv-1');
      expect(api.get).toHaveBeenCalledWith('/servicios/srv-1/cotizar-devolucion');
      expect(res).toEqual(mockCotizacion);
    });

    it('radicarDevolucion envía POST /servicios/:id/radicar-devolucion con el payload', async () => {
      const mockRespuesta = { id: 'dev-1', radicado: 'DEV-20261106-00001' };
      const dto = {
        banco: 'Bancolombia',
        tipo_cuenta: 'Ahorros',
        numero_cuenta: '1234567890',
        confirmacion_cuenta: '1234567890',
      };
      (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockRespuesta });

      const res = await serviciosApi.radicarDevolucion('srv-1', dto);
      expect(api.post).toHaveBeenCalledWith('/servicios/srv-1/radicar-devolucion', dto);
      expect(res).toEqual(mockRespuesta);
    });

    it('consultarDevolucion consulta GET /servicios/:id/devolucion y retorna null si falla', async () => {
      (api.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('404'));
      const res = await serviciosApi.consultarDevolucion('srv-1');
      expect(res).toBeNull();
    });

    it('getMisDevoluciones consulta GET /servicios/mis-devoluciones y retorna lista vacía si falla', async () => {
      const mockList = [{ id: 'dev-1', radicado: 'DEV-20261106-00001' }];
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: mockList });
      const res = await serviciosApi.getMisDevoluciones();
      expect(api.get).toHaveBeenCalledWith('/servicios/mis-devoluciones');
      expect(res).toEqual(mockList);

      (api.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('500'));
      const vacio = await serviciosApi.getMisDevoluciones();
      expect(vacio).toEqual([]);
    });
  });

  it('la API del módulo solo expone las funciones esperadas', () => {
    expect(Object.keys(serviciosApi).sort()).toEqual([
      'actualizarServicio',
      'cancelarServicio',
      'consultarDevolucion',
      'cotizarCancelacion',
      'cotizarDevolucion',
      'crearServicio',
      'getCatalogo',
      'getMisDevoluciones',
      'getReglas',
      'getServicio',
      'getTrackingServicio',
      'getVehiculosSeleccionables',
      'listarServicios',
      'radicarDevolucion',
    ]);
  });
});
