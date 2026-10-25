import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { pqrsApi } from './pqrsApi';
import type { CrearPqrsEntrada, PqrsItem, ServicioAsociable } from '../domain/tipos';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('pqrsApi', () => {
  const mockPqrs: PqrsItem = {
    id: 'pqrs-123',
    radicado: 1001,
    usuario_id: 'user-001',
    servicio_id: null,
    tipo: 'peticion',
    asunto: 'Consulta de horario',
    descripcion: 'Quisiera conocer el horario de atención.',
    estado: 'abierto',
    respuesta_admin: null,
    created_at: '2026-10-24T12:00:00Z',
    updated_at: '2026-10-24T12:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crear: envía POST /pqrs con el payload y retorna la PQRS radicada', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: mockPqrs });

    const payload: CrearPqrsEntrada = {
      tipo: 'peticion',
      asunto: 'Consulta de horario',
      descripcion: 'Quisiera conocer el horario de atención.',
    };

    const resultado = await pqrsApi.crear(payload);

    expect(api.post).toHaveBeenCalledWith('/pqrs', payload);
    expect(resultado).toEqual(mockPqrs);
  });

  it('misPqrs: envía GET /pqrs/mis-pqrs y retorna la lista de PQRS del usuario', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [mockPqrs] });

    const resultado = await pqrsApi.misPqrs();

    expect(api.get).toHaveBeenCalledWith('/pqrs/mis-pqrs');
    expect(resultado).toEqual([mockPqrs]);
  });

  it('obtenerDetalle: envía GET /pqrs/:id con el UUID y retorna la PQRS', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: mockPqrs });

    const resultado = await pqrsApi.obtenerDetalle('pqrs-123');

    expect(api.get).toHaveBeenCalledWith('/pqrs/pqrs-123');
    expect(resultado).toEqual(mockPqrs);
  });

  it('serviciosAsociables: envía GET /pqrs/servicios-asociables y retorna los servicios', async () => {
    const mockServicios: ServicioAsociable[] = [
      {
        id: 'serv-1',
        fecha: '2026-10-24T10:00:00Z',
        estado: 'servicio_finalizado',
        tipoLavado: 'Lavado General',
        placa: 'XYZ987',
      },
    ];

    vi.mocked(api.get).mockResolvedValueOnce({ data: mockServicios });

    const resultado = await pqrsApi.serviciosAsociables();

    expect(api.get).toHaveBeenCalledWith('/pqrs/servicios-asociables');
    expect(resultado).toEqual(mockServicios);
  });
});
