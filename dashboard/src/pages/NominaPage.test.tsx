import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NominaPage } from './NominaPage';
import { adminApi } from '../api/admin.api';
import type {
  CuentaBancariaAdminDto,
  ResumenNominaConductoresDto,
  ResumenLiquidacionLavaderosDto,
} from '../api/tipos';

vi.mock('../api/admin.api', () => ({
  adminApi: {
    getCuentasBancarias: vi.fn(),
    getCertificadoBancarioUrl: vi.fn(),
    aprobarCuentaBancaria: vi.fn(),
    rechazarCuentaBancaria: vi.fn(),
    getNominaConductores: vi.fn(),
    dispersarNominaConductor: vi.fn(),
    getLiquidacionLavaderos: vi.fn(),
    dispersarLiquidacionLavadero: vi.fn(),
  },
}));

describe('NominaPage Component (HU41)', () => {
  const mockCuentas: CuentaBancariaAdminDto[] = [
    {
      id: 'cta-1',
      usuarioId: 'usr-1',
      lavaderoId: null,
      rol: 'conductor',
      titularNombre: 'CARLOS ALBERTO PEREZ',
      tipoDocumento: 'CC',
      numeroDocumento: '1053000111',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '0700112233',
      numeroCuentaMascara: '****2233',
      correoNotificacion: 'carlos@test.com',
      tieneCertificacion: true,
      certificacionPath: 'cert/carlos.pdf',
      estadoVerificacion: 'pendiente',
      motivoRechazo: null,
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'cta-2',
      usuarioId: null,
      lavaderoId: 'lav-1',
      rol: 'lavadero',
      titularNombre: 'LAVADERO CENTRAL SAS',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      banco: 'Davivienda',
      tipoCuenta: 'Corriente',
      numeroCuenta: '4880998877',
      numeroCuentaMascara: '****8877',
      correoNotificacion: 'central@lavaderos.com',
      tieneCertificacion: false,
      certificacionPath: null,
      estadoVerificacion: 'aprobado',
      motivoRechazo: null,
      createdAt: '2026-11-02T10:00:00Z',
      updatedAt: '2026-11-02T10:00:00Z',
    },
  ];

  const mockNomina: ResumenNominaConductoresDto = {
    periodo: '2026-11',
    totalConductores: 2,
    conductoresConCuentaAprobada: 1,
    totalDispersar: 1300000,
    totalDispersado: 1300000,
    items: [
      {
        conductorId: 'cond-1',
        userId: 'usr-1',
        nombreCompleto: 'CARLOS ALBERTO PEREZ',
        cedula: '1053000111',
        salarioBase: 1300000,
        bonificaciones: 0,
        deducciones: 0,
        totalNeto: 1300000,
        periodo: '2026-11',
        estadoNomina: 'pendiente',
        fechaPago: null,
        comprobanteReferencia: null,
        banco: 'Bancolombia',
        tipoCuenta: 'Ahorros',
        numeroCuenta: '0700112233',
        numeroCuentaMascara: '****2233',
        cuentaAprobada: true,
      },
      {
        conductorId: 'cond-2',
        userId: 'usr-2',
        nombreCompleto: 'ANDRES FELIPE GOMEZ',
        cedula: '1053000222',
        salarioBase: 1300000,
        bonificaciones: 0,
        deducciones: 0,
        totalNeto: 1300000,
        periodo: '2026-11',
        estadoNomina: 'pagado',
        fechaPago: '2026-11-05T15:00:00Z',
        comprobanteReferencia: 'DISP-NOM-001',
        banco: 'Nequi',
        tipoCuenta: 'Ahorros',
        numeroCuenta: '3001234567',
        numeroCuentaMascara: '****4567',
        cuentaAprobada: true,
      },
    ],
  };

  const mockLavaderos: ResumenLiquidacionLavaderosDto = {
    desde: '2026-11-01',
    hasta: '2026-11-15',
    totalLavaderos: 1,
    granTotalPendiente: 160000,
    granTotalLiquidado: 320000,
    items: [
      {
        lavaderoId: 'lav-1',
        nombre: 'AutoSpa Chipre',
        direccion: 'Carrera 23 # 45-12',
        nit: '900555444',
        telefono: '3110009988',
        estado: 'activo',
        totalServiciosAtendidos: 10,
        montoPendiente: 160000,
        montoLiquidado: 320000,
        pendientesLiquidacionIds: ['liq-1', 'liq-2'],
        banco: 'Bancolombia',
        tipoCuenta: 'Ahorros',
        numeroCuenta: '0890123456',
        numeroCuentaMascara: '****3456',
        cuentaAprobada: true,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
    vi.mocked(adminApi.getCuentasBancarias).mockResolvedValue(mockCuentas);
    vi.mocked(adminApi.getNominaConductores).mockResolvedValue(mockNomina);
    vi.mocked(adminApi.getLiquidacionLavaderos).mockResolvedValue(mockLavaderos);
  });

  it('renderiza encabezado principal y carga cuentas bancarias en la pestaña por defecto', async () => {
    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Nómina, Cuentas y Dispersiones')).toBeInTheDocument();
    expect(screen.getByText('Auditoría de Cuentas Bancarias')).toBeInTheDocument();
    expect(screen.getByText('Devoluciones por Cancelación (HU42)')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('CARLOS ALBERTO PEREZ')).toBeInTheDocument();
      expect(screen.getByText('LAVADERO CENTRAL SAS')).toBeInTheDocument();
      expect(screen.getByText('0700112233')).toBeInTheDocument();
    });
  });

  it('permite aprobar una cuenta bancaria pendiente', async () => {
    vi.mocked(adminApi.aprobarCuentaBancaria).mockResolvedValueOnce({ ...mockCuentas[0]!, estadoVerificacion: 'aprobado' });

    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('CARLOS ALBERTO PEREZ')).toBeInTheDocument();
    });

    const botonAprobar = screen.getByRole('button', { name: /Aprobar/i });
    fireEvent.click(botonAprobar);

    await waitFor(() => {
      expect(adminApi.aprobarCuentaBancaria).toHaveBeenCalledWith('cta-1');
    });
  });

  it('permite abrir el modal de rechazo e ingresar un motivo para rechazar la cuenta', async () => {
    vi.mocked(adminApi.rechazarCuentaBancaria).mockResolvedValueOnce({ ...mockCuentas[0]!, estadoVerificacion: 'rechazado' });

    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('CARLOS ALBERTO PEREZ')).toBeInTheDocument();
    });

    const botonRechazar = screen.getAllByRole('button', { name: /Rechazar/i })[0]!;
    fireEvent.click(botonRechazar);

    expect(screen.getByText('Rechazar Cuenta Bancaria')).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText(/El certificado no coincide/i);
    fireEvent.change(textarea, { target: { value: 'Certificado bancario vencido o ilegible' } });

    const botonConfirmar = screen.getByRole('button', { name: /Confirmar Rechazo/i });
    fireEvent.click(botonConfirmar);

    await waitFor(() => {
      expect(adminApi.rechazarCuentaBancaria).toHaveBeenCalledWith('cta-1', 'Certificado bancario vencido o ilegible');
    });
  });

  it('cambia a la pestaña de Nómina Mensual Conductores y muestra totales y desprendibles', async () => {
    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    const tabNomina = screen.getByRole('button', { name: /Nómina Mensual Conductores/i });
    fireEvent.click(tabNomina);

    await waitFor(() => {
      expect(screen.getAllByText('$1.300.000 COP').length).toBeGreaterThan(0);
      expect(screen.getByText('ANDRES FELIPE GOMEZ')).toBeInTheDocument();
      expect(screen.getByText('Ref: DISP-NOM-001')).toBeInTheDocument();
    });
  });

  it('cambia a la pestaña de Liquidación Lavaderos y muestra acumulados por lavada', async () => {
    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    const tabLavaderos = screen.getByRole('button', { name: /Liquidación Lavaderos/i });
    fireEvent.click(tabLavaderos);

    await waitFor(() => {
      expect(screen.getByText('AutoSpa Chipre')).toBeInTheDocument();
      expect(screen.getAllByText('$160.000 COP').length).toBeGreaterThan(0);
      expect(screen.getByText(/Servicios atendidos:/i)).toBeInTheDocument();
    });
  });

  it('permite copiar el número de cuenta al portapapeles con feedback visual', async () => {
    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('CARLOS ALBERTO PEREZ')).toBeInTheDocument();
    });

    const botonesCopiar = screen.getAllByTitle('Copiar número de cuenta');
    expect(botonesCopiar.length).toBeGreaterThan(0);
    fireEvent.click(botonesCopiar[0]!);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('0700112233');
  });

  it('muestra mensaje de error si el navegador bloquea el portapapeles', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('Permission denied'));

    render(
      <MemoryRouter>
        <NominaPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('CARLOS ALBERTO PEREZ')).toBeInTheDocument();
    });

    const botonesCopiar = screen.getAllByTitle('Copiar número de cuenta');
    fireEvent.click(botonesCopiar[0]!);

    await waitFor(() => {
      expect(
        screen.getByText(/No se pudo copiar automáticamente al portapapeles/i),
      ).toBeInTheDocument();
    });
  });
});
