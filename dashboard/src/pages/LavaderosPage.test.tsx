import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LavaderosPage } from './LavaderosPage';
import { adminApi } from '../api/admin.api';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getLavaderos: vi.fn(),
    crearLavadero: vi.fn(),
    actualizarLavadero: vi.fn(),
    getTiposLavado: vi.fn(),
    crearTipoLavado: vi.fn(),
    actualizarTipoLavado: vi.fn(),
    eliminarTipoLavado: vi.fn(),
  },
  obtenerTodosLosRegistros: vi.fn(async () => []),
}));

describe('LavaderosPage - HU24 Control Administrativo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockLavaderos = [
    {
      id: 'lav-1',
      nombre: 'LavaCarTi Institucional Centro',
      direccion: 'Carrera 22 # 21-15',
      telefono: '3109876543',
      estado: 'activo',
      horarios: 'Lunes a Sábado: 8am - 6pm',
      visibleEnCatalogo: true,
      nit: '900111222-3',
      usuarioId: null, // Criterio 4: usuario_id es null para lavadero institucional
    },
    {
      id: 'lav-2',
      nombre: 'AutoSpa Aliado Palogrande',
      direccion: 'Calle 65 # 23-10',
      telefono: '3201234567',
      estado: 'activo',
      horarios: 'Todos los días: 7am - 8pm',
      visibleEnCatalogo: true,
      nit: '900333444-5',
      usuarioId: 'user-aliado-1',
    },
  ];

  it('renderiza la lista de lavaderos distinguiendo lavaderos institucionales (usuario_id null)', async () => {
    vi.mocked(adminApi.getLavaderos).mockResolvedValueOnce({
      items: mockLavaderos,
      total: 2,
      page: 1,
      limit: 15,
    });

    render(<LavaderosPage />);

    expect(screen.getByText('Cargando catálogo de lavaderos...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('LavaCarTi Institucional Centro')).toBeInTheDocument();
      expect(screen.getByText('AutoSpa Aliado Palogrande')).toBeInTheDocument();
      // Verifica badges de tipo
      expect(screen.getByText('Institucional')).toBeInTheDocument();
      expect(screen.getByText('Aliado')).toBeInTheDocument();
    });
  });

  it('abre el modal de creación de lavadero institucional al hacer clic en Nuevo Lavadero', async () => {
    vi.mocked(adminApi.getLavaderos).mockResolvedValueOnce({
      items: mockLavaderos,
      total: 2,
      page: 1,
      limit: 15,
    });

    render(<LavaderosPage />);

    await waitFor(() => {
      expect(screen.getByText('LavaCarTi Institucional Centro')).toBeInTheDocument();
    });

    const botonNuevo = screen.getByRole('button', { name: /Nuevo Lavadero/i });
    fireEvent.click(botonNuevo);

    expect(screen.getByText('Nuevo Lavadero Institucional')).toBeInTheDocument();
    expect(screen.getByText(/Nombre Comercial \*/i)).toBeInTheDocument();
  });

  it('abre el modal de catálogo de servicios al presionar Catálogo', async () => {
    vi.mocked(adminApi.getLavaderos).mockResolvedValueOnce({
      items: mockLavaderos,
      total: 2,
      page: 1,
      limit: 15,
    });

    vi.mocked(adminApi.getTiposLavado).mockResolvedValueOnce([
      {
        id: 'tipo-1',
        nombre: 'Lavado Completo Institucional',
        descripcion: 'Lavado a presión y aspirado',
        precioBase: 38000,
        duracionMinutos: 45,
        activo: true,
        lavaderoId: 'lav-1',
      },
    ]);

    render(<LavaderosPage />);

    await waitFor(() => {
      expect(screen.getByText('LavaCarTi Institucional Centro')).toBeInTheDocument();
    });

    const botonesCatalogo = screen.getAllByRole('button', { name: /Catálogo/i });
    fireEvent.click(botonesCatalogo[0]);

    await waitFor(() => {
      expect(
        screen.getByText(/Catálogo de Servicios: LavaCarTi Institucional Centro/i),
      ).toBeInTheDocument();
      expect(screen.getByText('Lavado Completo Institucional')).toBeInTheDocument();
      expect(screen.getByText('$38.000')).toBeInTheDocument();
    });
  });

  it('renderiza el botón para Exportar a PDF en la cabecera de la tabla', async () => {
    vi.mocked(adminApi.getLavaderos).mockResolvedValueOnce({
      items: mockLavaderos,
      total: mockLavaderos.length,
      page: 1,
      limit: 15,
    });

    render(<LavaderosPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /exportar a pdf/i })).toBeInTheDocument();
    });
  });
});
