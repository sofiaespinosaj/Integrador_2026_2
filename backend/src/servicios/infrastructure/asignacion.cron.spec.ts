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

// HU44 · RF-15 — Con la regla «foto obligatoria del conductor» activa, las ofertas NUEVAS solo van a conductores con foto. El cron solo lee
// servicios en `solicitado` (sin conductor): lo que ya está asignado o en curso no entra aquí, y el cron nunca cambia la disponibilidad de nadie.
describe('AsignacionCron · foto obligatoria del conductor (HU44, RF-15)', () => {
  const servicioFila = {
    id: 'svc-f',
    latitud_recogida: 4.6097,
    longitud_recogida: -74.0817,
    direccion_recogida: 'Cra 7 #72-10',
    latitud_lavadero: 4.615,
    longitud_lavadero: -74.085,
    precio: 60000,
    clientes: { nombre: 'Laura', apellido: 'Restrepo' },
    vehiculos: { placa: 'XYZ789', marca: 'Mazda', linea: 'CX-30' },
  };

  function armar(aptos: ((ids: string[]) => Promise<Set<string> | null>) | undefined) {
    const asignacion = {
      ofertaExpirada: vi.fn().mockResolvedValue(true),
      yaNotificados: vi.fn().mockResolvedValue(new Set()),
      resetAlreadyNotified: vi.fn().mockResolvedValue(undefined),
      iniciarOferta: vi.fn().mockResolvedValue(true),
    } as unknown as AsignacionService;
    const difusion = { broadcastOferta: vi.fn() } as unknown as AsignacionBroadcastGateway;
    const config = {
      getOrThrow: vi.fn().mockImplementation((k: string) => (k === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'test-key')),
    } as unknown as ConfigService;
    const fotos = aptos ? { conductoresAptos: vi.fn(aptos) } : undefined;
    const cron = new AsignacionCron(asignacion, difusion, config, fotos as never);
    const consultaServicios = {
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockResolvedValue({ data: [servicioFila], error: null }),
    };
    return { cron, asignacion, difusion, fotos, consultaServicios };
  }

  const ubicacion = {
    select: () => ({ eq: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { latitud: 4.61, longitud: -74.08 } }) }) }) }) }),
  };

  it('regla encendida: de los candidatos del RPC, solo recibe la oferta quien tiene foto', async () => {
    const m = armar(async () => new Set(['cond-2']));
    (m.cron as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(m.consultaServicios) }),
      rpc: vi.fn().mockResolvedValue({
        data: [
          { conductor_id: 'cond-1', distancia_m: 500 },
          { conductor_id: 'cond-2', distancia_m: 900 },
        ],
        error: null,
      }),
    };
    await m.cron.handleAsignacion();
    expect(m.asignacion.iniciarOferta).toHaveBeenCalledWith('svc-f', ['cond-2']);
    expect(m.difusion.broadcastOferta).toHaveBeenCalledWith(['cond-2'], expect.anything());
    expect(m.consultaServicios.eq).toHaveBeenCalledWith('estado', 'solicitado');
  });

  it('regla encendida y ninguno de los más cercanos tiene foto: busca entre TODOS los disponibles y ofrece al que sí la tiene', async () => {
    const m = armar(async (ids) => new Set(ids.filter((i) => i === 'cond-3')));
    (m.cron as unknown as { admin: unknown }).admin = {
      from: vi.fn((tabla: string) => {
        if (tabla === 'servicios') return { select: vi.fn().mockReturnValue(m.consultaServicios) };
        if (tabla === 'conductores') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { id: 'cond-1', user_id: 'u1' },
                  { id: 'cond-3', user_id: 'u3' },
                ],
              }),
            }),
          };
        }
        return ubicacion;
      }),
      rpc: vi.fn().mockResolvedValue({ data: [{ conductor_id: 'cond-1', distancia_m: 500 }], error: null }),
    };
    await m.cron.handleAsignacion();
    expect(m.asignacion.iniciarOferta).toHaveBeenCalledWith('svc-f', ['cond-3']);
  });

  it('regla encendida y nadie tiene foto: no se ofrece a nadie (el servicio espera a la siguiente ronda)', async () => {
    const m = armar(async () => new Set());
    (m.cron as unknown as { admin: unknown }).admin = {
      from: vi.fn((tabla: string) => {
        if (tabla === 'servicios') return { select: vi.fn().mockReturnValue(m.consultaServicios) };
        return { select: () => ({ eq: async () => ({ data: [{ id: 'cond-1', user_id: 'u1' }] }) }) };
      }),
      rpc: vi.fn().mockResolvedValue({ data: [{ conductor_id: 'cond-1', distancia_m: 500 }], error: null }),
    };
    await m.cron.handleAsignacion();
    expect(m.asignacion.iniciarOferta).not.toHaveBeenCalled();
    expect(m.difusion.broadcastOferta).not.toHaveBeenCalled();
  });

  it('regla encendida y no se puede comprobar la foto: falla cerrado, no se ofrece nada', async () => {
    const m = armar(async () => {
      throw new Error('base caída');
    });
    (m.cron as unknown as { admin: unknown }).admin = {
      from: vi.fn((tabla: string) => {
        if (tabla === 'servicios') return { select: vi.fn().mockReturnValue(m.consultaServicios) };
        return { select: () => ({ eq: async () => ({ data: [{ id: 'cond-1', user_id: 'u1' }] }) }) };
      }),
      rpc: vi.fn().mockResolvedValue({ data: [{ conductor_id: 'cond-1', distancia_m: 500 }], error: null }),
    };
    await m.cron.handleAsignacion();
    expect(m.difusion.broadcastOferta).not.toHaveBeenCalled();
  });

  it('regla apagada (conductoresAptos devuelve null): todo sigue igual que antes', async () => {
    const m = armar(async () => null);
    (m.cron as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(m.consultaServicios) }),
      rpc: vi.fn().mockResolvedValue({
        data: [
          { conductor_id: 'cond-1', distancia_m: 500 },
          { conductor_id: 'cond-2', distancia_m: 900 },
        ],
        error: null,
      }),
    };
    await m.cron.handleAsignacion();
    expect(m.asignacion.iniciarOferta).toHaveBeenCalledWith('svc-f', ['cond-1', 'cond-2']);
  });
});
