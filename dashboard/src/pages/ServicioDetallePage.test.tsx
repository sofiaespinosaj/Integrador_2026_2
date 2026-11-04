import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ServicioDetallePage } from './ServicioDetallePage';
import { adminApi } from '../api/admin.api';
import type { ServicioDetalleAdmin } from '../api/tipos';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getServicioDetalle: vi.fn(),
    getServicioTrazabilidad: vi.fn(),
    getServicioTelemetria: vi.fn(),
    getServicioChat: vi.fn(),
  },
}));

describe('ServicioDetallePage - HUM4 Notas especiales del cliente', () => {
  const mockServicioBase: ServicioDetalleAdmin = {
    id: 'srv-12345678-abcd',
    estado: 'solicitado',
    precio: 35000,
    creadoAt: '2026-11-04T10:00:00Z',
    fechaHoraRecogida: '2026-11-04T11:00:00Z',
    direccion: 'Calle 123 # 45-67, Edificio Los Pinos',
    tipoLavado: 'Lavado General',
    vehiculo: { placa: 'XYZ789', marca: 'Mazda', linea: 'CX-30' },
    cliente: { id: 'usr-1', nombre: 'Carlos Mendoza' },
    conductor: null,
    lavadero: null,
    indicacionesAcceso: 'Apto 402',
    montoCobroDesplazamiento: 0,
    notas: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminApi.getServicioTrazabilidad).mockResolvedValue({
      servicioId: 'srv-12345678-abcd',
      estado: 'solicitado',
      generadoAt: '2026-11-04T10:00:00Z',
      eventos: [],
    });
    vi.mocked(adminApi.getServicioTelemetria).mockResolvedValue({
      servicioId: 'srv-12345678-abcd',
      ocr: { disponible: false, mensaje: 'No disponible' },
      rostro: [],
      danos: {
        reporteId: null,
        version: null,
        estado: null,
        generadoPor: null,
        modelo: 'gpt-4o-mini',
        umbralesProvisionales: false,
        confianzaMinima: null,
        banda: null,
        alerta: false,
        hallazgos: [],
      },
      comparativo: {
        hayDiscrepancia: false,
        hallazgosNoCoinciden: 0,
        estadoReporte: 'cerrado',
        ronda: 0,
        escaladoAt: null,
        comentarioCliente: null,
        alerta: false,
      },
    });
    vi.mocked(adminApi.getServicioChat).mockResolvedValue({
      servicioId: 'srv-12345678-abcd',
      estadoServicio: 'solicitado',
      cliente: { id: 'usr-1', nombre: 'Carlos Mendoza' },
      conductor: null,
      mensajes: [],
    });
  });

  const renderComponente = (id = 'srv-12345678-abcd') => {
    return render(
      <MemoryRouter initialEntries={[`/servicios/${id}`]}>
        <Routes>
          <Route path="/servicios/:id" element={<ServicioDetallePage />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it('muestra las notas o recomendaciones especiales del cliente cuando existen', async () => {
    const servicioConNotas: ServicioDetalleAdmin = {
      ...mockServicioBase,
      notas: 'Cuidado con el retrovisor derecho que está flojo. No aspirar la cajuela.',
    };
    vi.mocked(adminApi.getServicioDetalle).mockResolvedValue(servicioConNotas);

    renderComponente();

    await waitFor(() => {
      expect(screen.getByText('Notas o recomendaciones especiales del cliente:')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Cuidado con el retrovisor derecho que está flojo. No aspirar la cajuela.'),
    ).toBeInTheDocument();
  });

  it('muestra texto por defecto cuando el cliente no ingresó notas especiales', async () => {
    vi.mocked(adminApi.getServicioDetalle).mockResolvedValue(mockServicioBase);

    renderComponente();

    await waitFor(() => {
      expect(screen.getByText('Notas o recomendaciones especiales del cliente:')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Sin instrucciones o recomendaciones especiales del cliente.'),
    ).toBeInTheDocument();
  });
});

