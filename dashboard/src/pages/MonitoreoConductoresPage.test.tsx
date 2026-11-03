import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MonitoreoConductoresPage } from './MonitoreoConductoresPage';
import { adminApi } from '../api/admin.api';
import type { ConductorEnVivoDto } from '../api/tipos';

// Mock de Mapbox GL JS para entorno JSDOM
vi.mock('../components/mapa/MapaConductoresEnVivo', () => ({
  MapaConductoresEnVivo: ({ conductores }: { conductores: ConductorEnVivoDto[] }) => (
    <div data-testid="mapa-mapbox-mock">
      <span>Mapa Mapbox Manizales</span>
      <span data-testid="marcadores-count">{conductores.length}</span>
      {conductores.map((c) => (
        <span key={c.id} data-testid={`pos-${c.id}`}>{`${c.latitud},${c.longitud}`}</span>
      ))}
    </div>
  ),
}));

// Mock del cliente Supabase con captura de callbacks Realtime
type RealtimeCallback = (payload: { new: any }) => void;
const realtimeCallbacks: {
  onInsertUbicacion?: RealtimeCallback;
  onUpdateConductor?: RealtimeCallback;
} = {};

vi.mock('../lib/supabase', () => {
  const channelObj = {
    on: vi.fn((_type: string, filter: { event: string; table: string }, cb: RealtimeCallback) => {
      if (filter.table === 'ubicaciones_conductor' && filter.event === 'INSERT') {
        realtimeCallbacks.onInsertUbicacion = cb;
      } else if (filter.table === 'conductores' && filter.event === 'UPDATE') {
        realtimeCallbacks.onUpdateConductor = cb;
      }
      return channelObj;
    }),
    subscribe: vi.fn((cb: (status: string) => void) => {
      cb('SUBSCRIBED');
      return { unsubscribe: vi.fn() };
    }),
  };

  return {
    supabase: {
      channel: vi.fn(() => channelObj),
      removeChannel: vi.fn(),
    },
  };
});

// Mock de la API administrativa
vi.mock('../api/admin.api', () => ({
  adminApi: {
    getConductoresEnVivo: vi.fn(),
  },
}));

describe('MonitoreoConductoresPage Component (HUM3)', () => {
  const mockConductores: ConductorEnVivoDto[] = [
    {
      id: 'cond-1',
      nombreCompleto: 'Carlos Alberto Perez',
      telefono: '3104567890',
      estadoDisponibilidad: 'disponible',
      latitud: 5.0689,
      longitud: -75.5174,
      ultimaActualizacion: '2026-11-01T10:00:00Z',
    },
    {
      id: 'cond-2',
      nombreCompleto: 'Luisa Fernanda Morales',
      telefono: '3209876543',
      estadoDisponibilidad: 'disponible',
      latitud: 5.0620,
      longitud: -75.5090,
      ultimaActualizacion: '2026-11-01T10:02:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    delete realtimeCallbacks.onInsertUbicacion;
    delete realtimeCallbacks.onUpdateConductor;
  });

  it('renderiza la sección de monitoreo con título y mapa interactivo', async () => {
    vi.mocked(adminApi.getConductoresEnVivo).mockResolvedValueOnce(mockConductores);

    render(
      <MemoryRouter>
        <MonitoreoConductoresPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Monitoreo de Conductores en Vivo')).toBeInTheDocument();
    expect(screen.getByText(/Mapa geoespacial en tiempo real/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('mapa-mapbox-mock')).toBeInTheDocument();
      expect(screen.getByText('Carlos Alberto Perez')).toBeInTheDocument();
      expect(screen.getByText('Luisa Fernanda Morales')).toBeInTheDocument();
      expect(screen.getByText('Realtime Activo')).toBeInTheDocument();
    });
  });

  it('filtra conductores correctamente por término de búsqueda', async () => {
    vi.mocked(adminApi.getConductoresEnVivo).mockResolvedValueOnce(mockConductores);

    render(
      <MemoryRouter>
        <MonitoreoConductoresPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Alberto Perez')).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText('Buscar por nombre o teléfono...');
    fireEvent.change(input, { target: { value: 'Luisa' } });

    expect(screen.queryByText('Carlos Alberto Perez')).not.toBeInTheDocument();
    expect(screen.getByText('Luisa Fernanda Morales')).toBeInTheDocument();
  });

  it('muestra mensaje amigable cuando no hay conductores en estado disponible', async () => {
    vi.mocked(adminApi.getConductoresEnVivo).mockResolvedValueOnce([]);

    render(
      <MemoryRouter>
        <MonitoreoConductoresPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('No hay conductores disponibles')).toBeInTheDocument();
    });
  });

  it('actualiza la posición del conductor en tiempo real al recibir un evento INSERT en ubicaciones_conductor', async () => {
    vi.mocked(adminApi.getConductoresEnVivo).mockResolvedValueOnce(mockConductores);

    render(
      <MemoryRouter>
        <MonitoreoConductoresPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('pos-cond-1')).toHaveTextContent('5.0689,-75.5174');
    });

    // Simular evento INSERT de nueva telemetría GPS para cond-1
    act(() => {
      realtimeCallbacks.onInsertUbicacion?.({
        new: {
          conductor_id: 'cond-1',
          latitud: 5.075,
          longitud: -75.52,
          created_at: '2026-11-01T10:15:00Z',
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('pos-cond-1')).toHaveTextContent('5.075,-75.52');
    });
  });

  it('remueve el conductor del mapa y panel cuando su estado cambia a ocupado o inactivo mediante UPDATE', async () => {
    vi.mocked(adminApi.getConductoresEnVivo).mockResolvedValueOnce(mockConductores);

    render(
      <MemoryRouter>
        <MonitoreoConductoresPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Carlos Alberto Perez')).toBeInTheDocument();
      expect(screen.getByTestId('marcadores-count')).toHaveTextContent('2');
    });

    // Simular evento UPDATE donde el conductor pasa a 'ocupado'
    act(() => {
      realtimeCallbacks.onUpdateConductor?.({
        new: {
          id: 'cond-1',
          estado_disponibilidad: 'ocupado',
        },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText('Carlos Alberto Perez')).not.toBeInTheDocument();
      expect(screen.getByText('Luisa Fernanda Morales')).toBeInTheDocument();
      expect(screen.getByTestId('marcadores-count')).toHaveTextContent('1');
    });
  });
});

