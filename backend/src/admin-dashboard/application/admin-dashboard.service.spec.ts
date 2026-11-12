import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminDashboardController } from '../presentation/admin-dashboard.controller.js';
import type { AdminDashboardRepositorio } from './admin-dashboard.repositorio.js';

const mockRepo = (parcial: Partial<AdminDashboardRepositorio> = {}): AdminDashboardRepositorio =>
  ({
    esAdministrador: vi.fn(async () => true),
    serviciosEnRango: vi.fn(async () => []),
    ingresosAcumulados: vi.fn(async () => 150000),
    eventosDeServicios: vi.fn(async () => []),
    estadosVerificacionConductores: vi.fn(async () => ['aprobado', 'pendiente', 'inactivo']),
    alertasReportesEscalados: vi.fn(async () => []),
    alertasBajaConfianza: vi.fn(async () => []),
    alertasRostroFallido: vi.fn(async () => []),
    alertasConductoresPendientes: vi.fn(async () => []),
    alertasDevolucionesPendientes: vi.fn(async () => []),
    listarServicios: vi.fn(async () => ({ items: [], page: 1, limit: 20, total: 0 })),
    obtenerServicio: vi.fn(async (id: string) => (id === 's1' ? ({ id: 's1', estado: 'servicio_finalizado' } as any) : null)),
    reportesDeServicio: vi.fn(async () => []),
    rostrosDeServicio: vi.fn(async () => []),
    listarConductores: vi.fn(async () => ({ items: [], page: 1, limit: 20, total: 0 })),
    listarConductoresDisponiblesEnVivo: vi.fn(async () => []),
    obtenerConductor: vi.fn(async (id: string) => (id === 'c1' ? ({ id: 'c1', nombre: 'Carlos Gomez' } as any) : null)),
    actualizarEstadoConductor: vi.fn(async (id: string, estado: string) =>
      id === 'c1' ? ({ id: 'c1', nombre: 'Carlos Gomez', estadoVerificacion: estado } as any) : null,
    ),
    listarClientes: vi.fn(async () => ({ items: [], page: 1, limit: 20, total: 0 })),
    actualizarEstadoCliente: vi.fn(async (id: string, verificado: boolean) =>
      id === 'cl1' ? ({ id: 'cl1', nombre: 'Ana Diaz', rostroVerificado: verificado } as any) : null,
    ),
    listarVehiculos: vi.fn(async () => ({ items: [], page: 1, limit: 20, total: 0 })),
    listarLavaderos: vi.fn(async () => ({ items: [], page: 1, limit: 20, total: 0 })),
    totalPqrsAbiertas: vi.fn(async () => 0),
    listarDevoluciones: vi.fn(async () => [
      { id: 'dev-1', radicado: 'DEV-20261106-00001', estado: 'pendiente', montoADevolver: 50000 },
    ]),
    obtenerDevolucionPorId: vi.fn(async (id: string) =>
      id === 'dev-1'
        ? ({ id: 'dev-1', radicado: 'DEV-20261106-00001', estado: 'pendiente', montoADevolver: 50000 } as any)
        : null,
    ),
    gestionarDevolucion: vi.fn(async (id: string, datos: any) => ({
      id,
      ...datos,
    })),
    aprobarCuentaBancaria: vi.fn(async (id: string, adminId: string) => ({ id, estadoVerificacion: 'aprobado', verificadoPor: adminId })),
    rechazarCuentaBancaria: vi.fn(async (id: string, motivo: string, adminId: string) => ({ id, estadoVerificacion: 'rechazado', motivoRechazo: motivo, verificadoPor: adminId })),
    listarCuentasBancarias: vi.fn(async () => []),
    obtenerUrlCertificadoBancario: vi.fn(async () => ({ url: 'https://ejemplo.com/cert.pdf' })),
    listarNominaConductores: vi.fn(async () => ({ periodo: '2026-11', items: [] })),
    dispersarNominaConductor: vi.fn(async () => ({ procesados: 1 })),
    listarLiquidacionLavaderos: vi.fn(async () => ({ items: [] })),
    dispersarLiquidacionLavadero: vi.fn(async () => ({ liquidados: 1 })),
    ...parcial,
  }) as unknown as AdminDashboardRepositorio;

describe('AdminDashboardService', () => {
  it('delega esAdministrador al repositorio', async () => {
    const repo = mockRepo();
    const service = new AdminDashboardService(repo);
    expect(await service.esAdministrador('u1')).toBe(true);
    expect(repo.esAdministrador).toHaveBeenCalledWith('u1');
  });

  describe('detalleServicio y detalleConductor (404)', () => {
    it('lanza NotFoundException si el servicio no existe', async () => {
      const service = new AdminDashboardService(mockRepo());
      await expect(service.detalleServicio('inexistente')).rejects.toThrow(NotFoundException);
    });

    it('devuelve el servicio si existe', async () => {
      const service = new AdminDashboardService(mockRepo());
      const s = await service.detalleServicio('s1');
      expect(s).toMatchObject({ id: 's1' });
    });

    it('lanza NotFoundException si el conductor no existe', async () => {
      const service = new AdminDashboardService(mockRepo());
      await expect(service.detalleConductor('c999')).rejects.toThrow(NotFoundException);
    });

    it('devuelve el conductor si existe', async () => {
      const service = new AdminDashboardService(mockRepo());
      const c = await service.detalleConductor('c1');
      expect(c).toMatchObject({ id: 'c1' });
    });
  });

  describe('actualización manual de estados', () => {
    it('actualiza el estado de verificación del conductor', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);
      const res = await service.actualizarEstadoConductor('c1', 'verificado');
      expect(res).toMatchObject({ id: 'c1', estadoVerificacion: 'verificado' });
      expect(repo.actualizarEstadoConductor).toHaveBeenCalledWith('c1', 'verificado');
    });

    it('lanza NotFoundException al actualizar conductor inexistente', async () => {
      const service = new AdminDashboardService(mockRepo());
      await expect(service.actualizarEstadoConductor('no-existe', 'verificado')).rejects.toThrow(NotFoundException);
    });

    it('actualiza el estado de verificación del cliente', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);
      const res = await service.actualizarEstadoCliente('cl1', true);
      expect(res).toMatchObject({ id: 'cl1', rostroVerificado: true });
      expect(repo.actualizarEstadoCliente).toHaveBeenCalledWith('cl1', true);
    });

    it('lanza NotFoundException al actualizar cliente inexistente', async () => {
      const service = new AdminDashboardService(mockRepo());
      await expect(service.actualizarEstadoCliente('no-existe', true)).rejects.toThrow(NotFoundException);
    });
  });

  describe('metricas', () => {
    it('consolida los indicadores de servicios, ingresos y conductores', async () => {
      const repo = mockRepo({
        serviciosEnRango: vi.fn(async () => [
          { id: 's1', estado: 'servicio_finalizado', precio: 50000, montoCobroDesplazamiento: 0, createdAt: '2026-10-01' },
          { id: 's2', estado: 'cancelado', precio: 40000, montoCobroDesplazamiento: 10000, createdAt: '2026-10-02' },
        ]),
      });
      const service = new AdminDashboardService(repo);
      const metricas = await service.metricas();

      expect(metricas.totalServicios).toBe(2);
      expect(metricas.completados).toBe(1);
      expect(metricas.cancelados).toBe(1);
      expect(metricas.ingresos.periodo).toBe(50000);
      expect(metricas.ingresos.cobrosPorCancelacion).toBe(10000);
      expect(metricas.conductores).toEqual({
        activos: 1,
        pendientesAprobacion: 1,
        otros: 1,
        total: 3,
      });
      expect(metricas.pqrs.disponible).toBe(true);
      expect(metricas.pqrs.abiertas).toBe(0);
    });
  });

  describe('telemetria', () => {
    it('evalúa correctamente reportes de daños y biometría', async () => {
      const repo = mockRepo({
        reportesDeServicio: vi.fn(async () => [
          {
            id: 'r1',
            version: 1,
            estado: 'con_discrepancia',
            generadoPor: 'ia',
            modelo: 'vit-car-v2',
            ronda: 1,
            escaladoAt: '2026-10-01T12:00:00Z',
            hallazgos: [{ id: 'h1', tipo: 'rayon', confianza: 0.35, origen: 'ia', estado: 'confirmado', noCoincide: true }],
          } as any,
        ]),
        rostrosDeServicio: vi.fn(async () => [
          { id: 'v1', persona: 'conductor' as const, intento: 1, coincidencia: 95, pruebaVida: true, resultado: 'aprobado' },
        ]),
      });
      const service = new AdminDashboardService(repo);
      const telemetria = await service.telemetria('s1');

      expect(telemetria.danos.alerta).toBe(true);
      expect(telemetria.danos.banda).toBe('baja');
      expect(telemetria.comparativo.hayDiscrepancia).toBe(true);
      expect(telemetria.rostro[0]?.alerta).toBe(false);
    });
  });

  describe('HUM3: listarConductoresDisponiblesEnVivo', () => {
    it('delega al repositorio y retorna los conductores disponibles con ubicación', async () => {
      const conductoresMock = [
        {
          id: 'c-1',
          nombreCompleto: 'Juan Perez',
          telefono: '3001234567',
          estadoDisponibilidad: 'disponible',
          latitud: 5.0689,
          longitud: -75.5174,
          ultimaActualizacion: '2026-11-01T12:00:00Z',
        },
      ];
      const repo = mockRepo({
        listarConductoresDisponiblesEnVivo: vi.fn(async () => conductoresMock),
      });
      const service = new AdminDashboardService(repo);
      const resultado = await service.listarConductoresDisponiblesEnVivo();
      expect(resultado).toEqual(conductoresMock);
    });

    it('el endpoint en AdminDashboardController delega correctamente al servicio', async () => {
      const conductoresMock = [
        {
          id: 'c-1',
          nombreCompleto: 'Juan Perez',
          telefono: '3001234567',
          estadoDisponibilidad: 'disponible',
          latitud: 5.0689,
          longitud: -75.5174,
          ultimaActualizacion: '2026-11-01T12:00:00Z',
        },
      ];
      const repo = mockRepo({
        listarConductoresDisponiblesEnVivo: vi.fn(async () => conductoresMock),
      });
      const service = new AdminDashboardService(repo);
      const controller = new AdminDashboardController(service);

      const resultado = await controller.conductoresEnVivo();
      expect(resultado).toEqual(conductoresMock);
      expect(repo.listarConductoresDisponiblesEnVivo).toHaveBeenCalledTimes(1);
    });
  });

  describe('HU-M5: parámetros de búsqueda y filtrado en listados de administración', () => {
    it('listarConductores transfiere correctamente estado, buscar, disponibilidad y paginación al repositorio', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);
      const controller = new AdminDashboardController(service);

      await controller.conductores({
        page: 2,
        limit: 15,
        estado: 'verificado',
        disponibilidad: 'disponible',
        buscar: 'Carlos Gomez',
      });

      expect(repo.listarConductores).toHaveBeenCalledWith(
        'verificado',
        { page: 2, limit: 15 },
        'Carlos Gomez',
        'disponible',
      );
    });

    it('listarClientes transfiere correctamente buscar, estado y paginación al repositorio', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);
      const controller = new AdminDashboardController(service);

      await controller.clientes({
        page: 3,
        limit: 15,
        buscar: 'Ana Diaz',
        estado: 'verificado',
      });

      expect(repo.listarClientes).toHaveBeenCalledWith(
        { page: 3, limit: 15 },
        'Ana Diaz',
        'verificado',
      );
    });

    it('listarVehiculos transfiere correctamente buscar y paginación al repositorio', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);
      const controller = new AdminDashboardController(service);

      await controller.vehiculos({
        page: 1,
        limit: 15,
        buscar: 'ABC123',
      });

      expect(repo.listarVehiculos).toHaveBeenCalledWith(
        { page: 1, limit: 15 },
        'ABC123',
      );
    });

    it('listarDevoluciones y gestionarDevolucion funcionan correctamente con validaciones fail-closed', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);

      const lista = await service.listarDevoluciones({ estado: 'pendiente' });
      expect(lista).toHaveLength(1);
      expect(repo.listarDevoluciones).toHaveBeenCalledWith({ estado: 'pendiente' });

      await expect(service.detalleDevolucion('inexistente')).rejects.toThrow(NotFoundException);
      const det = await service.detalleDevolucion('dev-1');
      expect(det.id).toBe('dev-1');

      // Falla si es reembolsado y no envía referencia
      await expect(
        service.gestionarDevolucion('dev-1', 'admin-1', {
          estado: 'reembolsado',
          referenciaTransferencia: '   ',
        }),
      ).rejects.toThrow('Debes ingresar la referencia');

      // Falla si es rechazado y no envía motivo
      await expect(
        service.gestionarDevolucion('dev-1', 'admin-1', {
          estado: 'rechazado',
          motivoRechazo: '',
        }),
      ).rejects.toThrow('Debes ingresar el motivo de rechazo');

      // Éxito al reembolsar con comprobante
      const res = await service.gestionarDevolucion('dev-1', 'admin-1', {
        estado: 'reembolsado',
        referenciaTransferencia: 'TRANSF-987654',
      });
      expect(res.estado).toBe('reembolsado');
      expect(repo.gestionarDevolucion).toHaveBeenCalledWith('dev-1', {
        estado: 'reembolsado',
        referenciaTransferencia: 'TRANSF-987654',
        comprobanteUrl: null,
        motivoRechazo: null,
        gestionadoPor: 'admin-1',
      });
    });
  });

  describe('HU41: Auditoría Bancaria y Dispersiones de Nómina', () => {
    it('aprobarCuentaBancaria y rechazarCuentaBancaria registran el adminId verificador', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);

      const resAprob = await service.aprobarCuentaBancaria('cta-1', 'admin-super-id');
      expect(resAprob.verificadoPor).toBe('admin-super-id');
      expect(repo.aprobarCuentaBancaria).toHaveBeenCalledWith('cta-1', 'admin-super-id');

      const resRech = await service.rechazarCuentaBancaria('cta-2', 'Certificado borroso', 'admin-super-id');
      expect(resRech.verificadoPor).toBe('admin-super-id');
      expect(resRech.motivoRechazo).toBe('Certificado borroso');
      expect(repo.rechazarCuentaBancaria).toHaveBeenCalledWith('cta-2', 'Certificado borroso', 'admin-super-id');
    });

    it('rechazarCuentaBancaria lanza BadRequestException si el motivo está vacío o en blanco', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);

      await expect(service.rechazarCuentaBancaria('cta-1', '', 'admin-1')).rejects.toThrow('motivo');
      await expect(service.rechazarCuentaBancaria('cta-1', '   ', 'admin-1')).rejects.toThrow('motivo');
    });

    it('dispersarNominaConductor y dispersarLiquidacionLavadero delegan al repositorio', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);

      await service.dispersarNominaConductor('2026-11', 'REF-NOM-001', 'admin-1');
      expect(repo.dispersarNominaConductor).toHaveBeenCalledWith('2026-11', 'REF-NOM-001', 'admin-1');

      await service.dispersarLiquidacionLavadero('lav-1', 'REF-LAV-001', '2026-11');
      expect(repo.dispersarLiquidacionLavadero).toHaveBeenCalledWith('lav-1', 'REF-LAV-001', '2026-11');
    });

    it('dispersarNominaConductor y dispersarLiquidacionLavadero lanzan BadRequestException si la referencia está vacía', async () => {
      const repo = mockRepo();
      const service = new AdminDashboardService(repo);

      await expect(service.dispersarNominaConductor('2026-11', '', 'admin-1')).rejects.toThrow('referencia');
      await expect(service.dispersarNominaConductor('2026-11', '   ', 'admin-1')).rejects.toThrow('referencia');
      await expect(service.dispersarLiquidacionLavadero('lav-1', '', '2026-11')).rejects.toThrow('referencia');
      await expect(service.dispersarLiquidacionLavadero('lav-1', '   ', '2026-11')).rejects.toThrow('referencia');
    });
  });
});
