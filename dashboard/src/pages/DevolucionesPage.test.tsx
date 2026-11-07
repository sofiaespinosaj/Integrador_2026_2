import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DevolucionesPage } from './DevolucionesPage';
import { adminApi } from '../api/admin.api';
import type { DevolucionAdminDto } from '../api/tipos';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getDevoluciones: vi.fn(),
    gestionarDevolucion: vi.fn(),
  },
}));

describe('DevolucionesPage Component (HU42/HU41)', () => {
  const mockDevoluciones: DevolucionAdminDto[] = [
    {
      id: 'dev-1',
      radicado: 'DEV-20261106-00001',
      servicioId: 'srv-101',
      clienteId: 'cli-1',
      usuarioId: 'usr-1',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      motivoCancelacion: 'Viaje cancelado',
      titularNombre: 'Carlos Alberto Gomez',
      tipoDocumento: 'CC',
      numeroDocumento: '1053849201',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '98765432101',
      numeroCuentaMascara: '****2101',
      correoNotificacion: 'carlos@test.com',
      estado: 'pendiente',
      motivoRechazo: null,
      referenciaTransferencia: null,
      comprobanteUrl: null,
      gestionadoPor: null,
      gestionadoAt: null,
      createdAt: '2026-11-06T10:00:00Z',
      updatedAt: '2026-11-06T10:00:00Z',
    },
    {
      id: 'dev-2',
      radicado: 'DEV-20261106-00002',
      servicioId: 'srv-102',
      clienteId: 'cli-2',
      usuarioId: 'usr-2',
      montoPagado: 40000,
      esCancelacionTardia: true,
      porcentajePenalizacion: 15,
      montoPenalizacion: 6000,
      montoADevolver: 34000,
      motivoCancelacion: 'Imprevisto tardío',
      titularNombre: 'María Fernanda Ruiz',
      tipoDocumento: 'CC',
      numeroDocumento: '1054778899',
      banco: 'Nequi',
      tipoCuenta: 'Deposito_Bajo_Monto',
      numeroCuenta: '3001234567',
      numeroCuentaMascara: '****4567',
      correoNotificacion: 'maria@test.com',
      estado: 'reembolsado',
      motivoRechazo: null,
      referenciaTransferencia: 'NEQUI-998877',
      comprobanteUrl: 'https://comprobantes.com/nequi.png',
      gestionadoPor: 'admin-1',
      gestionadoAt: '2026-11-06T12:00:00Z',
      createdAt: '2026-11-06T09:00:00Z',
      updatedAt: '2026-11-06T12:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminApi.getDevoluciones).mockResolvedValue(mockDevoluciones);
    vi.mocked(adminApi.gestionarDevolucion).mockResolvedValue({} as any);

    // Mock de clipboard
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  it('renderiza encabezado, métricas KPI y las fichas de devolución con datos completos para dispersión', async () => {
    render(
      <MemoryRouter>
        <DevolucionesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Cargando solicitudes de devolución...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Gestión de Devoluciones & Reembolsos')).toBeInTheDocument();
      // Radicados visibles
      expect(screen.getByText('DEV-20261106-00001')).toBeInTheDocument();
      expect(screen.getByText('DEV-20261106-00002')).toBeInTheDocument();
    });

    // Titular oficial y cédula
    expect(screen.getByText('Carlos Alberto Gomez')).toBeInTheDocument();
    expect(screen.getByText(/1053849201/)).toBeInTheDocument();

    // Banco y tipo de cuenta
    expect(screen.getByText('Bancolombia')).toBeInTheDocument();
    expect(screen.getByText('Ahorros')).toBeInTheDocument();

    // Cuenta descifrada visible para dispersión
    expect(screen.getByText('98765432101')).toBeInTheDocument();

    // Monto exacto a transferir
    expect(screen.getByText('$50.000 COP')).toBeInTheDocument();
  });

  it('permite copiar el número de cuenta al portapapeles con un clic', async () => {
    render(
      <MemoryRouter>
        <DevolucionesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('DEV-20261106-00001')).toBeInTheDocument();
    });

    const botonCopiar = screen.getAllByTitle('Copiar número de cuenta al portapapeles')[0];
    fireEvent.click(botonCopiar);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('98765432101');
    await waitFor(() => {
      expect(screen.getByText('¡Copiado!')).toBeInTheDocument();
    });
  });

  it('permite abrir el modal de reembolso y liquidar con referencia bancaria', async () => {
    render(
      <MemoryRouter>
        <DevolucionesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('DEV-20261106-00001')).toBeInTheDocument();
    });

    // Abrir modal de reembolso
    const botonReembolsar = screen.getByText('Registrar Reembolso Realizado');
    fireEvent.click(botonReembolsar);

    expect(screen.getByText('Confirmar Reembolso Bancario')).toBeInTheDocument();

    // Ingresar referencia
    const inputRef = screen.getByPlaceholderText('Ej: TRANSF-892341, APROB-102934');
    fireEvent.change(inputRef, { target: { value: 'TRANSF-776655' } });

    // Confirmar
    const botonConfirmar = screen.getByText('Confirmar Reembolso');
    fireEvent.click(botonConfirmar);

    await waitFor(() => {
      expect(adminApi.gestionarDevolucion).toHaveBeenCalledWith('dev-1', {
        estado: 'reembolsado',
        referenciaTransferencia: 'TRANSF-776655',
        comprobanteUrl: undefined,
      });
    });
  });

  it('permite abrir el modal de rechazo e ingresar el motivo correspondiente', async () => {
    render(
      <MemoryRouter>
        <DevolucionesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('DEV-20261106-00001')).toBeInTheDocument();
    });

    // Abrir modal de rechazo
    const botonRechazar = screen.getByText('Rechazar');
    fireEvent.click(botonRechazar);

    expect(screen.getByText('Rechazar Solicitud de Devolución')).toBeInTheDocument();

    // Ingresar motivo
    const textareaMotivo = screen.getByPlaceholderText('Indica el motivo por el cual se rechaza la solicitud...');
    fireEvent.change(textareaMotivo, { target: { value: 'Cuenta no pertenece al titular registrado' } });

    // Confirmar
    const botonConfirmar = screen.getByText('Confirmar Rechazo');
    fireEvent.click(botonConfirmar);

    await waitFor(() => {
      expect(adminApi.gestionarDevolucion).toHaveBeenCalledWith('dev-1', {
        estado: 'rechazado',
        motivoRechazo: 'Cuenta no pertenece al titular registrado',
      });
    });
  });

  it('las tarjetas KPI de arriba conservan los totales globales cuando se cambia de pestaña', async () => {
    render(
      <MemoryRouter>
        <DevolucionesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('DEV-20261106-00001')).toBeInTheDocument();
    });

    // En mockDevoluciones hay 1 pendiente y 1 reembolsada ($34.000)
    // Cambiamos a la pestaña "Reembolsadas"
    const tabReembolsadas = screen.getByText('Reembolsadas');
    fireEvent.click(tabReembolsadas);

    // Solo se debe mostrar la solicitud reembolsada en la lista
    expect(screen.queryByText('DEV-20261106-00001')).not.toBeInTheDocument();
    expect(screen.getByText('DEV-20261106-00002')).toBeInTheDocument();

    // Pero los KPIs superiores DEBEN mantener el conteo global (Pendientes: 1, no 0)
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('$34.000')).toBeInTheDocument();
  });
});
