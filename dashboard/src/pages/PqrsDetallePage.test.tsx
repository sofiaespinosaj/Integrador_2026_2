import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PqrsDetallePage } from './PqrsDetallePage';
import { adminApi } from '../api/admin.api';
import type { PqrsDetalleAdmin } from '../api/tipos';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getPqrsDetalle: vi.fn(),
    actualizarPqrs: vi.fn(),
  },
}));

describe('PqrsDetallePage Component', () => {
  const mockPqrs: PqrsDetalleAdmin = {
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
      nombre: 'Cliente',
      apellido: 'Ejemplo',
      email: 'cliente@ejemplo.com',
      telefono: '3001234567',
      rol: 'cliente',
    },
    servicio: {
      id: 'srv-1',
      estado: 'servicio_finalizado',
      precio: 45000,
      created_at: '2026-10-24T08:00:00Z',
      direccion_recogida: 'Calle 100 # 15-20',
      direccion_entrega: 'Carrera 7 # 72-10',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderConRuta = (id = 'pqrs-111') => {
    return render(
      <MemoryRouter initialEntries={[`/pqrs/${id}`]}>
        <Routes>
          <Route path="/pqrs/:id" element={<PqrsDetallePage />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it('renderiza loading y luego muestra todos los detalles del radicado', async () => {
    vi.mocked(adminApi.getPqrsDetalle).mockResolvedValueOnce(mockPqrs);

    renderConRuta();

    expect(screen.getByText('Cargando información del radicado...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Radicado #5001')).toBeInTheDocument();
    });

    expect(screen.getByText('Vehículo entregado sucio')).toBeInTheDocument();
    expect(screen.getByText('El lavado no cubrió las llantas adecuadamente.')).toBeInTheDocument();
    expect(screen.getByText('Cliente Ejemplo')).toBeInTheDocument();
    expect(screen.getByText('cliente@ejemplo.com')).toBeInTheDocument();
    expect(screen.getByText(/Servicio ID: srv-1/i)).toBeInTheDocument();
    expect(screen.getByText(/servicio_finalizado/i)).toBeInTheDocument();
  });

  it('permite cambiar el estado operativo y guardarlo', async () => {
    vi.mocked(adminApi.getPqrsDetalle).mockResolvedValueOnce(mockPqrs);
    vi.mocked(adminApi.actualizarPqrs).mockResolvedValueOnce({
      ...mockPqrs,
      estado: 'en_proceso',
    });

    renderConRuta();

    await waitFor(() => {
      expect(screen.getByText('Radicado #5001')).toBeInTheDocument();
    });

    const selector = screen.getByDisplayValue('Radicada (Abierta)');
    fireEvent.change(selector, { target: { value: 'en_proceso' } });

    const botonGuardarEstado = screen.getByRole('button', { name: /Guardar Estado/i });
    expect(botonGuardarEstado).not.toBeDisabled();
    fireEvent.click(botonGuardarEstado);

    await waitFor(() => {
      expect(adminApi.actualizarPqrs).toHaveBeenCalledWith('pqrs-111', { estado: 'en_proceso' });
    });

    expect(await screen.findByText('Cambios guardados exitosamente.')).toBeInTheDocument();
  });

  it('permite redactar y enviar una respuesta oficial del administrador', async () => {
    vi.mocked(adminApi.getPqrsDetalle).mockResolvedValueOnce(mockPqrs);
    vi.mocked(adminApi.actualizarPqrs).mockResolvedValueOnce({
      ...mockPqrs,
      respuesta_admin: 'Se ha gestionado la solicitud y programado un nuevo lavado de cortesía.',
      estado: 'resuelto',
    });

    renderConRuta();

    await waitFor(() => {
      expect(screen.getByText('Radicado #5001')).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText('Redacta la respuesta formal a esta solicitud...');
    fireEvent.change(textarea, {
      target: { value: 'Se ha gestionado la solicitud y programado un nuevo lavado de cortesía.' },
    });

    const botonEnviarRespuesta = screen.getByRole('button', { name: /Enviar Respuesta Oficial/i });
    expect(botonEnviarRespuesta).not.toBeDisabled();
    fireEvent.click(botonEnviarRespuesta);

    await waitFor(() => {
      expect(adminApi.actualizarPqrs).toHaveBeenCalledWith('pqrs-111', {
        respuesta_admin: 'Se ha gestionado la solicitud y programado un nuevo lavado de cortesía.',
        estado: 'resuelto',
      });
    });

    expect(await screen.findByText('Cambios guardados exitosamente.')).toBeInTheDocument();
    // Confirma que los datos del solicitante y servicio no se pierden
    expect(screen.getByText('Cliente Ejemplo')).toBeInTheDocument();
    expect(screen.getByText('cliente@ejemplo.com')).toBeInTheDocument();
  });

  it('muestra estado de error si la carga falla', async () => {
    vi.mocked(adminApi.getPqrsDetalle).mockRejectedValueOnce(new Error('PQRS inexistente o error de red'));

    renderConRuta();

    await waitFor(() => {
      expect(screen.getByText('PQRS inexistente o error de red')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Volver a la bandeja/i })).toBeInTheDocument();
  });

  it('muestra banner de error cuando falla la acción de guardar cambios', async () => {
    vi.mocked(adminApi.getPqrsDetalle).mockResolvedValueOnce(mockPqrs);
    vi.mocked(adminApi.actualizarPqrs).mockRejectedValueOnce(new Error('Error de conexión con el servidor'));

    renderConRuta();

    await waitFor(() => {
      expect(screen.getByText('Radicado #5001')).toBeInTheDocument();
    });

    const selector = screen.getByDisplayValue('Radicada (Abierta)');
    fireEvent.change(selector, { target: { value: 'en_proceso' } });

    const botonGuardarEstado = screen.getByRole('button', { name: /Guardar Estado/i });
    fireEvent.click(botonGuardarEstado);

    await waitFor(() => {
      expect(screen.getByText('Error de conexión con el servidor')).toBeInTheDocument();
    });
  });
});
