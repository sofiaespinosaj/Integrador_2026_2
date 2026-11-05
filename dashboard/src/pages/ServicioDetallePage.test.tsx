import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ServicioDetallePage } from './ServicioDetallePage';
import { adminApi } from '../api/admin.api';
import * as exportarChatModulo from '../utils/exportarChat';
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

  describe('HU-M6: Descarga del historial de chat', () => {
    it('muestra el botón "Descargar Chat" deshabilitado con el indicador "Sin mensajes" si el chat no tiene mensajes', async () => {
      vi.mocked(adminApi.getServicioDetalle).mockResolvedValue(mockServicioBase);
      vi.mocked(adminApi.getServicioChat).mockResolvedValue({
        servicioId: 'srv-12345678-abcd',
        estadoServicio: 'solicitado',
        cliente: { id: 'usr-1', nombre: 'Carlos Mendoza' },
        conductor: null,
        mensajes: [],
      });

      renderComponente();

      await waitFor(() => {
        expect(screen.getByText('Historial de Mensajes')).toBeInTheDocument();
      });

      // Cambiar a la pestaña de chat
      fireEvent.click(screen.getByText('Historial de Mensajes'));

      const botonDescargar = screen.getByRole('button', { name: /descargar chat/i });
      expect(botonDescargar).toBeDisabled();
      expect(screen.getByText('Sin mensajes')).toBeInTheDocument();
    });

    it('habilita el botón "Descargar Chat" e invoca la descarga cuando existen mensajes asociados', async () => {
      const spyDescarga = vi.spyOn(exportarChatModulo, 'descargarHistorialChatTxt').mockImplementation(() => {});

      vi.mocked(adminApi.getServicioDetalle).mockResolvedValue(mockServicioBase);
      vi.mocked(adminApi.getServicioChat).mockResolvedValue({
        servicioId: 'srv-12345678-abcd',
        estadoServicio: 'solicitado',
        cliente: { id: 'usr-1', nombre: 'Carlos Mendoza' },
        conductor: { id: 'cond-1', nombre: 'Juan Conductor' },
        mensajes: [
          {
            id: 'm1',
            servicioId: 'srv-12345678-abcd',
            remitenteId: 'usr-1',
            remitenteNombre: 'Carlos Mendoza',
            remitenteRol: 'cliente',
            contenido: 'Hola, ya salgo',
            leidoAt: null,
            createdAt: '2026-11-04T10:05:00Z',
          },
        ],
      });

      renderComponente();

      await waitFor(() => {
        expect(screen.getByText('Historial de Mensajes')).toBeInTheDocument();
      });

      // Cambiar a pestaña chat
      fireEvent.click(screen.getByText('Historial de Mensajes'));

      const botonDescargar = screen.getByRole('button', { name: /descargar chat/i });
      expect(botonDescargar).toBeEnabled();
      expect(screen.queryByText('Sin mensajes')).not.toBeInTheDocument();

      fireEvent.click(botonDescargar);
      expect(spyDescarga).toHaveBeenCalledTimes(1);

      spyDescarga.mockRestore();
    });

    it('habilita el botón "Exportar a PDF" e invoca la generación de PDF cuando existen mensajes asociados', async () => {
      const spyPdf = vi.spyOn(exportarChatModulo, 'descargarHistorialChatPdf').mockImplementation(() => new Uint8Array());

      vi.mocked(adminApi.getServicioDetalle).mockResolvedValue(mockServicioBase);
      vi.mocked(adminApi.getServicioChat).mockResolvedValue({
        servicioId: 'srv-12345678-abcd',
        estadoServicio: 'solicitado',
        cliente: { id: 'usr-1', nombre: 'Carlos Mendoza' },
        conductor: { id: 'cond-1', nombre: 'Juan Conductor' },
        mensajes: [
          {
            id: 'm1',
            servicioId: 'srv-12345678-abcd',
            remitenteId: 'usr-1',
            remitenteNombre: 'Carlos Mendoza',
            remitenteRol: 'cliente',
            contenido: 'Hola, ya salgo',
            leidoAt: null,
            createdAt: '2026-11-04T10:05:00Z',
          },
        ],
      });

      renderComponente();

      await waitFor(() => {
        expect(screen.getByText('Historial de Mensajes')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Historial de Mensajes'));

      const botonPdf = screen.getByRole('button', { name: /exportar a pdf/i });
      expect(botonPdf).toBeEnabled();

      fireEvent.click(botonPdf);
      expect(spyPdf).toHaveBeenCalledTimes(1);

      spyPdf.mockRestore();
    });
  });
});

