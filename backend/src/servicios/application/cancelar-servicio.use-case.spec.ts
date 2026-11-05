import { ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import {
  CODIGO_CANCELACION_CAMBIO,
  CODIGO_SERVICIO_YA_AVANZO,
  MSG_CANCELACION_CAMBIO,
  MSG_SERVICIO_YA_AVANZO,
  type CotizacionCancelacion,
  type LoVisto,
  type ResultadoCancelacion,
} from '../domain/cancelacion.js';
import type { Reloj } from '../domain/reloj.js';
import type { ServicioDetalleGuardado } from '../domain/servicio.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { MSG_NO_ENCONTRADO } from './acciones-servicio.js';
import type { CancelacionRepositorio } from './cancelacion.repositorio.js';
import { CancelarServicioUseCase } from './cancelar-servicio.use-case.js';
import type { NotificadorCancelacion } from './notificador-cancelacion.js';

const AHORA = new Date('2026-10-06T19:10:00.000Z');

const servicio = (estado = 'solicitado'): ServicioDetalleGuardado => ({
  id: 's-1',
  estado,
  clienteId: 'cli-1',
  tipoLavado: { id: 't-1', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'v-1', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: new Date(AHORA.getTime() + 48 * 3_600_000).toISOString(),
  indicacionesAcceso: null,
  notas: null,
  creadoAt: '2026-10-05T01:24:32.250Z',
});

const COTIZACION_CON_COBRO: CotizacionCancelacion = {
  estadoPermiteCancelar: true,
  aplicaCobro: true,
  monto: null,
  minutosRestantes: 95,
  horaVencida: false,
  limiteSinCobro: '2026-10-06T19:45:00.000Z',
  conductorAsignado: true,
  ahora: AHORA.toISOString(),
};

const cancelado = (
  extra: Partial<{ aplicoCobro: boolean; monto: number | null; conductorId: string | null }> = {},
): ResultadoCancelacion => ({
  tipo: 'cancelado',
  aplicoCobro: false,
  monto: null,
  canceladoAt: AHORA.toISOString(),
  conductorId: null,
  ...extra,
});

function preparar() {
  const servicios = {
    // Por defecto: identidad SIN verificar (cancelar no la exige).
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: false }),
    buscarDetalle: vi.fn().mockResolvedValue(servicio('cancelado')),
  };
  const cancelacion = { cancelar: vi.fn().mockResolvedValue(cancelado()), cotizar: vi.fn() };
  const notificador = { servicioCancelado: vi.fn().mockResolvedValue(undefined) };
  const reloj: Reloj = { ahora: () => AHORA };
  const useCase = new CancelarServicioUseCase(
    servicios as unknown as ServiciosRepositorio,
    cancelacion as unknown as CancelacionRepositorio,
    notificador as unknown as NotificadorCancelacion,
    reloj,
  );
  return { servicios, cancelacion, notificador, useCase };
}

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error;
  }
  throw new Error('Se esperaba un error');
};

describe('CancelarServicioUseCase', () => {
  let avisos: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    avisos = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => avisos.mockRestore());

  describe('quién puede', () => {
    it('sin perfil de cliente → 403 y no toca la base', async () => {
      const { servicios, cancelacion, useCase } = preparar();
      servicios.buscarClientePorUsuario.mockResolvedValue(null);
      expect(await fallo(useCase.execute('u-1', 's-1'))).toBeInstanceOf(ForbiddenException);
      expect(cancelacion.cancelar).not.toHaveBeenCalled();
    });

    it('con la identidad SIN verificar sí cancela (una persona siempre debe poder cancelar lo suyo)', async () => {
      const { useCase } = preparar();
      expect((await useCase.execute('u-1', 's-1')).estado).toBe('cancelado');
    });

    it('servicio ajeno o inexistente → 404 «Servicio no encontrado» (lo decide la base) y no avisa a nadie', async () => {
      const { cancelacion, notificador, useCase } = preparar();
      cancelacion.cancelar.mockRejectedValue(new NotFoundException(MSG_NO_ENCONTRADO));
      const e = await fallo(useCase.execute('u-1', 'de-otro'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e.message).toBe('Servicio no encontrado');
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });
  });

  describe('lo que se envía a la base', () => {
    it('el usuario de la sesión, el servicio de la ruta y lo que el cliente vio', async () => {
      const { cancelacion, useCase } = preparar();
      const visto: LoVisto = { aplicaCobro: true, monto: 8000 };
      await useCase.execute('u-42', 's-7', visto);
      expect(cancelacion.cancelar).toHaveBeenCalledWith('u-42', 's-7', visto);
    });

    it('sin cotización envía null (compatibilidad con la app anterior)', async () => {
      const { cancelacion, useCase } = preparar();
      await useCase.execute('u-1', 's-1');
      expect(cancelacion.cancelar).toHaveBeenCalledWith('u-1', 's-1', null);
    });
  });

  describe('respuesta', () => {
    it('sin cobro: el detalle más cancelacion { aplicoCobro: false, monto: null }, sin el cliente', async () => {
      const { useCase } = preparar();
      const r = await useCase.execute('u-1', 's-1', { aplicaCobro: false, monto: null });
      expect(r.estado).toBe('cancelado');
      expect(r.cancelacion).toEqual({ aplicoCobro: false, monto: null });
      expect(r).not.toHaveProperty('clienteId');
      expect(r.acciones.puedeCancelar).toBe(false);
    });

    it('con cobro y monto nulo («valor por definir»): lo guardado, sin convertir a 0', async () => {
      const { cancelacion, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue(cancelado({ aplicoCobro: true, monto: null, conductorId: 'c-1' }));
      const r = await useCase.execute('u-1', 's-1', { aplicaCobro: true, monto: null });
      expect(r.cancelacion).toEqual({ aplicoCobro: true, monto: null });
    });

    it('con cobro y monto: devuelve el monto guardado', async () => {
      const { cancelacion, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue(cancelado({ aplicoCobro: true, monto: 8000, conductorId: 'c-1' }));
      expect((await useCase.execute('u-1', 's-1', { aplicaCobro: true, monto: 8000 })).cancelacion).toEqual({
        aplicoCobro: true,
        monto: 8000,
      });
    });

    it('lee el detalle del cliente de la sesión', async () => {
      const { servicios, useCase } = preparar();
      await useCase.execute('u-1', 's-9');
      expect(servicios.buscarDetalle).toHaveBeenCalledWith('s-9', 'cli-1');
    });
  });

  describe('409 por cambio de costo (lo cobrado = lo mostrado)', () => {
    it('cambió la bandera o el monto → 409 CANCELACION_CAMBIO con la cotización nueva y no avisa a nadie', async () => {
      const { cancelacion, notificador, servicios, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue({ tipo: 'cambio_cotizacion', cotizacion: COTIZACION_CON_COBRO });
      const e = await fallo(useCase.execute('u-1', 's-1', { aplicaCobro: false, monto: null }));
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toEqual({
        message: MSG_CANCELACION_CAMBIO,
        code: CODIGO_CANCELACION_CAMBIO,
        cotizacion: COTIZACION_CON_COBRO,
      });
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
      expect(servicios.buscarDetalle).not.toHaveBeenCalled();
    });

    it('sin cotización y con cobro: la base responde cambio_cotizacion → 409 con la cotización (no cancela)', async () => {
      const { cancelacion, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue({ tipo: 'cambio_cotizacion', cotizacion: COTIZACION_CON_COBRO });
      const e = await fallo(useCase.execute('u-1', 's-1'));
      expect((e as ConflictException).getResponse()).toMatchObject({ code: CODIGO_CANCELACION_CAMBIO });
    });

    it('el código del cambio es distinto del de «ya avanzó»', () => {
      expect(CODIGO_CANCELACION_CAMBIO).not.toBe(CODIGO_SERVICIO_YA_AVANZO);
    });
  });

  describe('«ya avanzó»', () => {
    it('el 409 de la base se propaga con su código y su mensaje', async () => {
      const { cancelacion, useCase } = preparar();
      cancelacion.cancelar.mockRejectedValue(
        new ConflictException({ message: MSG_SERVICIO_YA_AVANZO, code: CODIGO_SERVICIO_YA_AVANZO }),
      );
      const e = await fallo(useCase.execute('u-1', 's-1', { aplicaCobro: false, monto: null }));
      expect((e as ConflictException).getResponse()).toMatchObject({
        message: 'El servicio ya avanzó y no se puede cancelar',
        code: 'SERVICIO_YA_AVANZO',
      });
    });
  });

  describe('idempotencia', () => {
    it('ya cancelado → 200 con lo guardado y el notificador NO se llama otra vez', async () => {
      const { cancelacion, notificador, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue({
        tipo: 'idempotente',
        aplicoCobro: true,
        monto: 8000,
        canceladoAt: AHORA.toISOString(),
        conductorId: null,
      });
      const r = await useCase.execute('u-1', 's-1', { aplicaCobro: false, monto: null });
      expect(r.cancelacion).toEqual({ aplicoCobro: true, monto: 8000 });
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });
  });

  describe('notificar al conductor', () => {
    it('solo si había conductor, con los dos ids y nada más', async () => {
      const { cancelacion, notificador, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue(cancelado({ aplicoCobro: true, conductorId: 'c-1' }));
      await useCase.execute('u-1', 's-1', { aplicaCobro: true, monto: null });
      expect(notificador.servicioCancelado).toHaveBeenCalledTimes(1);
      expect(notificador.servicioCancelado).toHaveBeenCalledWith({ servicioId: 's-1', conductorId: 'c-1' });
    });

    it('sin conductor no avisa a nadie', async () => {
      const { notificador, useCase } = preparar();
      await useCase.execute('u-1', 's-1');
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });

    it('si el notificador falla, la cancelación NO se deshace y la respuesta es la misma', async () => {
      const { cancelacion, notificador, useCase } = preparar();
      cancelacion.cancelar.mockResolvedValue(cancelado({ aplicoCobro: true, conductorId: 'c-1' }));
      notificador.servicioCancelado.mockRejectedValue(new Error('el aviso falló: Calle 12 # 3-45'));
      const r = await useCase.execute('u-1', 's-1', { aplicaCobro: true, monto: null });
      expect(r.estado).toBe('cancelado');
      expect(r.cancelacion).toEqual({ aplicoCobro: true, monto: null });
      // y el aviso del fallo no lleva el contenido del error
      expect(avisos.mock.calls.map((c: unknown[]) => String(c[0])).join(' ')).not.toContain('Calle 12');
    });
  });

  describe('concurrencia (repositorio en memoria que imita a la base)', () => {
    // Un solo servicio con un estado; `cancelar` lo bloquea de forma lógica: el primero gana y el segundo ve el resultado.
    function conBaseEnMemoria(estadoInicial: string) {
      const estado = { valor: estadoInicial, conductor: 'c-1' };
      const cancelacion: CancelacionRepositorio = {
        cotizar: vi.fn(),
        cancelar: vi.fn(async (): Promise<ResultadoCancelacion> => {
          if (estado.valor === 'cancelado') {
            return { tipo: 'idempotente', aplicoCobro: false, monto: null, canceladoAt: AHORA.toISOString(), conductorId: null };
          }
          if (!['solicitado', 'conductor_asignado', 'en_camino_recogida'].includes(estado.valor)) {
            throw new ConflictException({ message: MSG_SERVICIO_YA_AVANZO, code: CODIGO_SERVICIO_YA_AVANZO });
          }
          estado.valor = 'cancelado';
          return cancelado({ conductorId: estado.conductor });
        }),
      };
      const servicios = {
        buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: true }),
        buscarDetalle: vi.fn(async () => servicio(estado.valor)),
      };
      const notificador = { servicioCancelado: vi.fn().mockResolvedValue(undefined) };
      const reloj: Reloj = { ahora: () => AHORA };
      const useCase = new CancelarServicioUseCase(
        servicios as unknown as ServiciosRepositorio,
        cancelacion,
        notificador as unknown as NotificadorCancelacion,
        reloj,
      );
      return { estado, useCase, notificador };
    }

    it('dos cancelaciones a la vez: una cancela y la otra recibe lo guardado; el conductor se avisa UNA vez', async () => {
      const { useCase, notificador } = conBaseEnMemoria('conductor_asignado');
      const [a, b] = await Promise.all([useCase.execute('u-1', 's-1'), useCase.execute('u-1', 's-1')]);
      expect(a.estado).toBe('cancelado');
      expect(b.estado).toBe('cancelado');
      expect(notificador.servicioCancelado).toHaveBeenCalledTimes(1);
    });

    it('si el conductor avanzó primero (en_camino_recogida → inspeccion_inicial), la cancelación pierde con 409 «ya avanzó»', async () => {
      const { estado, useCase, notificador } = conBaseEnMemoria('en_camino_recogida');
      estado.valor = 'inspeccion_inicial'; // el avance ganó la carrera
      const e = await fallo(useCase.execute('u-1', 's-1', { aplicaCobro: false, monto: null }));
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toMatchObject({ code: CODIGO_SERVICIO_YA_AVANZO });
      expect(estado.valor).toBe('inspeccion_inicial');
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });
  });
});
