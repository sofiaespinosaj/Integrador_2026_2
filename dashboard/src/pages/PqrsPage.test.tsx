import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PqrsPage } from './PqrsPage';
import { adminApi } from '../api/admin.api';
import type { PqrsDetalleAdmin } from '../api/tipos';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getPqrs: vi.fn(),
  },
  obtenerTodosLosRegistros: vi.fn(async () => []),
}));

describe('PqrsPage Component', () => {
  const mockPqrs: PqrsDetalleAdmin[] = [
    {
      id: 'pqrs-111',
      radicado: 5001,
      usuario_id: 'usr-1',
      servicio_id: 'srv-1',
      tipo: 'queja',
      asunto: 'Vehículo entregado sucio',
      descripcion: 'El lavado no cubrió las llantas adecuadamente.',
      estado: 'abierto',
      respuesta_admin: null,
      created_at: '2026-10-24T10:00:00Z',
      updated_at: '2026-10-24T10:00:00Z',
      usuario: {
        id: 'usr-1',
        nombre: 'Pepito',
        apellido: 'Perez',
        email: 'pepito@ejemplo.com',
        rol: 'cliente',
      },
      servicio: {
        id: 'srv-1',
        estado: 'servicio_finalizado',
      },
    },
    {
      id: 'pqrs-222',
      radicado: 5002,
      usuario_id: 'usr-2',
      servicio_id: null,
      tipo: 'peticion',
      asunto: 'Consulta sobre factura electrónica',
      descripcion: 'Solicito el PDF de la factura del servicio.',
      estado: 'resuelto',
      respuesta_admin: 'Factura adjunta enviada al correo.',
      created_at: '2026-10-23T15:00:00Z',
      updated_at: '2026-10-24T09:00:00Z',
      usuario: {
        id: 'usr-2',
        nombre: 'Carlos',
        apellido: 'Mendoza',
        email: 'carlos@ejemplo.com',
        rol: 'conductor',
      },
      servicio: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza encabezado, métricas KPI y listado de PQRS', async () => {
    vi.mocked(adminApi.getPqrs).mockResolvedValueOnce({
      items: mockPqrs,
      total: 2,
    });

    render(
      <MemoryRouter>
        <PqrsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Bandeja de Gestión de PQRS')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Vehículo entregado sucio')).toBeInTheDocument();
      expect(screen.getByText('Consulta sobre factura electrónica')).toBeInTheDocument();
      expect(screen.getByText('#5001')).toBeInTheDocument();
      expect(screen.getByText('#5002')).toBeInTheDocument();
      expect(screen.getByText('Pepito Perez')).toBeInTheDocument();
      expect(screen.getByText('Carlos Mendoza')).toBeInTheDocument();
    });
  });

  it('muestra mensaje cuando no hay resultados', async () => {
    vi.mocked(adminApi.getPqrs).mockResolvedValueOnce({
      items: [],
      total: 0,
    });

    render(
      <MemoryRouter>
        <PqrsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('No se encontraron radicados de PQRS')).toBeInTheDocument();
    });
  });

  it('muestra mensaje de error cuando la API falla', async () => {
    vi.mocked(adminApi.getPqrs).mockRejectedValueOnce(new Error('Fallo de conexión al servidor'));

    render(
      <MemoryRouter>
        <PqrsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Fallo de conexión al servidor')).toBeInTheDocument();
    });
  });

  it('renderiza el botón para Exportar a PDF en la cabecera', async () => {
    vi.mocked(adminApi.getPqrs).mockResolvedValueOnce({
      items: mockPqrs,
      total: mockPqrs.length,
    });

    render(
      <MemoryRouter>
        <PqrsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /exportar a pdf/i })).toBeInTheDocument();
    });
  });
});
