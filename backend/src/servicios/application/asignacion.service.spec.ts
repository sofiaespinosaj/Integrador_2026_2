import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AsignacionService } from './asignacion.service.js';
import { RedisService } from '../../common/redis/redis.service.js';

describe('AsignacionService', () => {
  let service: AsignacionService;
  let redisMock: RedisService;

  beforeEach(() => {
    redisMock = {
      hasActiveOffer: vi.fn(),
      saveOffers: vi.fn(),
      addAlreadyNotified: vi.fn(),
      getAlreadyNotified: vi.fn(),
      acquireWinnerLock: vi.fn(),
      releaseWinnerLock: vi.fn(),
      removeConductorFromOffer: vi.fn(),
      clearServicio: vi.fn(),
    } as unknown as RedisService;

    service = new AsignacionService(redisMock);
  });

  it('iniciarOferta guarda oferta en Redis si no hay oferta activa', async () => {
    vi.mocked(redisMock.hasActiveOffer).mockResolvedValue(false);

    const res = await service.iniciarOferta('svc-1', ['c1', 'c2']);
    expect(res).toBe(true);
    expect(redisMock.saveOffers).toHaveBeenCalledWith('svc-1', ['c1', 'c2'], 120);
    expect(redisMock.addAlreadyNotified).toHaveBeenCalledWith('svc-1', ['c1', 'c2']);
  });

  it('iniciarOferta retorna false si ya hay oferta activa vigente', async () => {
    vi.mocked(redisMock.hasActiveOffer).mockResolvedValue(true);

    const res = await service.iniciarOferta('svc-1', ['c1']);
    expect(res).toBe(false);
    expect(redisMock.saveOffers).not.toHaveBeenCalled();
  });

  it('yaNotificados retorna conjunto de conductores notificados', async () => {
    vi.mocked(redisMock.getAlreadyNotified).mockResolvedValue(['c1', 'c2']);

    const set = await service.yaNotificados('svc-1');
    expect(set.has('c1')).toBe(true);
    expect(set.has('c2')).toBe(true);
    expect(set.has('c3')).toBe(false);
  });

  it('tryAcquireWinner delega a acquireWinnerLock de Redis', async () => {
    vi.mocked(redisMock.acquireWinnerLock).mockResolvedValue(true);

    const gano = await service.tryAcquireWinner('svc-1', 'c1');
    expect(gano).toBe(true);
    expect(redisMock.acquireWinnerLock).toHaveBeenCalledWith('svc-1', 'c1', 120);
  });

  it('revertirWinner libera el lock de Redis', async () => {
    await service.revertirWinner('svc-1');
    expect(redisMock.releaseWinnerLock).toHaveBeenCalledWith('svc-1');
  });

  it('rechazarOferta remueve el conductor y lo añade a notificados', async () => {
    await service.rechazarOferta('svc-1', 'c1');
    expect(redisMock.removeConductorFromOffer).toHaveBeenCalledWith('svc-1', 'c1');
    expect(redisMock.addAlreadyNotified).toHaveBeenCalledWith('svc-1', ['c1']);
  });

  it('limpiar invoca clearServicio en Redis', async () => {
    await service.limpiar('svc-1');
    expect(redisMock.clearServicio).toHaveBeenCalledWith('svc-1');
  });

  describe('HU10 – notificarClienteConductorAsignado', () => {
    const consulta = (data: unknown, error: unknown = null) => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data, error }) }),
      }),
    });

    const crearServicio = (tablas: Record<string, unknown>) => {
      const mail = { notificarClienteConductorAsignado: vi.fn().mockResolvedValue(true) };
      const svc = new AsignacionService(redisMock, mail as never);
      (svc as unknown as { adminClient: unknown }).adminClient = {
        from: vi.fn((t: string) => tablas[t]),
        auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'auth@x.com' } } }) } },
      };
      return { svc, mail };
    };

    it('arma el payload con los datos del servicio, vehículo, lavadero y conductor', async () => {
      const { svc, mail } = crearServicio({
        servicios: consulta({
          fecha_hora_recogida: '2026-10-13T20:30:00.000Z',
          direccion_recogida: 'Calle 10 # 20-30',
          precio: '45000',
          clientes: { nombre: 'Laura', apellido: 'G', correo: 'laura@x.com', user_id: 'u1' },
          vehiculos: { placa: 'ABC123', marca: 'Mazda', linea: 'CX-5', color: 'Rojo' },
          lavaderos: [{ nombre: 'Lavadero Central', direccion: 'Cra 7' }],
        }),
        conductores: consulta({ nombre: 'Carlos', apellido: 'Pérez', calificacion_prom: '4.75' }),
      });

      await svc.notificarClienteConductorAsignado('svc-1', 'cond-1');

      const payload = mail.notificarClienteConductorAsignado.mock.calls[0][0];
      expect(payload.cliente).toEqual({ nombre: 'Laura', email: 'laura@x.com' });
      expect(payload.conductor).toEqual({ nombreCompleto: 'Carlos Pérez', calificacion: 4.75 });
      expect(payload.vehiculo.placa).toBe('ABC123');
      expect(payload.lavadero).toEqual({ nombre: 'Lavadero Central', direccion: 'Cra 7' });
      expect(payload.servicio.hora).toMatch(/3:30/); // 20:30 UTC = 3:30 p. m. Bogotá
      expect(payload.servicio.precioTotal).toMatch(/45\.000/);
      expect(JSON.stringify(payload)).not.toMatch(/svc-1|cond-1|u1/);
    });

    it('usa el correo de auth.users si clientes.correo está vacío', async () => {
      const { svc, mail } = crearServicio({
        servicios: consulta({
          fecha_hora_recogida: '2026-10-13T20:30:00.000Z',
          direccion_recogida: 'X',
          precio: 1000,
          clientes: { nombre: 'Laura', apellido: null, correo: null, user_id: 'u1' },
          vehiculos: null,
          lavaderos: null,
        }),
        conductores: consulta({ nombre: 'Carlos', apellido: null, calificacion_prom: null }),
      });

      await svc.notificarClienteConductorAsignado('svc-1', 'cond-1');
      const payload = mail.notificarClienteConductorAsignado.mock.calls[0][0];
      expect(payload.cliente.email).toBe('auth@x.com');
      expect(payload.conductor.calificacion).toBeNull();
      expect(payload.lavadero).toBeNull();
    });

    it('nunca lanza: si la consulta falla, solo registra y no envía', async () => {
      const { svc, mail } = crearServicio({
        servicios: consulta(null, { message: 'boom' }),
        conductores: consulta(null),
      });
      await expect(svc.notificarClienteConductorAsignado('svc-1', 'cond-1')).resolves.toBeUndefined();
      expect(mail.notificarClienteConductorAsignado).not.toHaveBeenCalled();
    });

    it('nunca lanza si el envío del correo explota', async () => {
      const { svc, mail } = crearServicio({
        servicios: consulta({
          fecha_hora_recogida: '2026-10-13T20:30:00.000Z',
          direccion_recogida: 'X',
          precio: 1000,
          clientes: { nombre: 'Laura', apellido: null, correo: 'l@x.com', user_id: 'u1' },
          vehiculos: null,
          lavaderos: null,
        }),
        conductores: consulta(null),
      });
      mail.notificarClienteConductorAsignado.mockRejectedValue(new Error('SendGrid caído'));
      await expect(svc.notificarClienteConductorAsignado('svc-1', 'cond-1')).resolves.toBeUndefined();
    });
  });
});
