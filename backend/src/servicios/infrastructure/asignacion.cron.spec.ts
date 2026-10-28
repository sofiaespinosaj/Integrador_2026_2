import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { AsignacionCron } from './asignacion.cron.js';
import { AsignacionService } from '../application/asignacion.service.js';
import { AsignacionBroadcastGateway } from '../application/asignacion-broadcast.gateway.js';

describe('AsignacionCron', () => {
  let cron: AsignacionCron;
  let asignacionService: AsignacionService;
  let broadcast: AsignacionBroadcastGateway;
  let configService: ConfigService;

  beforeEach(() => {
    asignacionService = {
      ofertaExpirada: vi.fn(),
      yaNotificados: vi.fn().mockResolvedValue(new Set()),
      iniciarOferta: vi.fn().mockResolvedValue(true),
    } as unknown as AsignacionService;

    broadcast = {
      broadcastOferta: vi.fn(),
      broadcastEstado: vi.fn(),
    } as unknown as AsignacionBroadcastGateway;

    configService = {
      getOrThrow: vi.fn().mockImplementation((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    cron = new AsignacionCron(asignacionService, broadcast, configService);
  });

  it('debe estar definido', () => {
    expect(cron).toBeDefined();
  });

  it('no procesa ofertas si la oferta anterior aún está vigente en Redis (TTL 120s)', async () => {
    const servicioFila = {
      id: 'svc-1',
      latitud_recogida: 4.6097,
      longitud_recogida: -74.0817,
      direccion_recogida: 'Calle 100 #15-20',
      latitud_lavadero: 4.61,
      longitud_lavadero: -74.08,
      precio: 50000,
      clientes: { nombre: 'Carlos', apellido: 'Gomez' },
      vehiculos: { placa: 'ABC123', marca: 'Toyota', linea: 'Corolla' },
    };

    const queryMock = {
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockResolvedValue({ data: [servicioFila], error: null }),
    };

    (cron as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryMock),
      }),
    };

    // La oferta NO ha expirado
    vi.mocked(asignacionService.ofertaExpirada).mockResolvedValue(false);

    await cron.handleAsignacion();

    expect(asignacionService.iniciarOferta).not.toHaveBeenCalled();
    expect(broadcast.broadcastOferta).not.toHaveBeenCalled();
    expect(queryMock.eq).toHaveBeenCalledWith('estado', 'solicitado');
    expect(queryMock.eq).toHaveBeenCalledWith('estado_pago', 'pagado');
  });

  it('emite oferta a conductores cercanos cuando la oferta previa expiró o es nueva', async () => {
    const servicioFila = {
      id: 'svc-2',
      latitud_recogida: 4.6097,
      longitud_recogida: -74.0817,
      direccion_recogida: 'Cra 7 #72-10',
      latitud_lavadero: 4.615,
      longitud_lavadero: -74.085,
      precio: 60000,
      clientes: { nombre: 'Laura', apellido: 'Restrepo' },
      vehiculos: { placa: 'XYZ789', marca: 'Mazda', linea: 'CX-30' },
    };

    const queryMock = {
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockResolvedValue({ data: [servicioFila], error: null }),
    };

    (cron as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(queryMock),
      }),
      rpc: vi.fn().mockResolvedValue({
        data: [
          { conductor_id: 'cond-1', distancia_m: 850 },
          { conductor_id: 'cond-2', distancia_m: 1200 },
        ],
        error: null,
      }),
    };

    vi.mocked(asignacionService.ofertaExpirada).mockResolvedValue(true);
    vi.mocked(asignacionService.iniciarOferta).mockResolvedValue(true);

    await cron.handleAsignacion();

    expect(asignacionService.iniciarOferta).toHaveBeenCalledWith('svc-2', ['cond-1', 'cond-2']);
    expect(broadcast.broadcastOferta).toHaveBeenCalledWith(
      ['cond-1', 'cond-2'],
      expect.objectContaining({
        servicioId: 'svc-2',
        gananciaEstimada: 9000, // 15% de 60000
        cliente: { nombre: 'Laura Restrepo' },
        vehiculo: expect.objectContaining({ placa: 'XYZ789' }),
      }),
    );
  });
});
