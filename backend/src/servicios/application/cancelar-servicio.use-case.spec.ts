import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Reloj } from '../domain/reloj.js';
import type { ServicioDetalleGuardado } from '../domain/servicio.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { CancelarServicioUseCase } from './cancelar-servicio.use-case.js';

const AHORA = new Date('2026-10-06T19:10:00.000Z');
const MS_HORA = 3_600_000;
const MSG_PLAZO = 'No es posible cancelar sin penalización o cargo según la política del servicio';
const MSG_ESTADO = 'Este servicio ya no se puede cancelar desde la app';

const servicio = (deltaMs: number, estado = 'solicitado'): ServicioDetalleGuardado => ({
  id: 's-1',
  estado,
  clienteId: 'cli-1',
  tipoLavado: { id: 't-1', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'v-1', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: new Date(AHORA.getTime() + deltaMs).toISOString(),
  indicacionesAcceso: null,
  creadoAt: '2026-10-05T01:24:32.250Z',
});

function preparar(delta = 48 * MS_HORA) {
  const repo = {
    // Por defecto: identidad SIN verificar (cancelar no la exige).
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: false }),
    buscarDetalle: vi.fn().mockResolvedValue(servicio(delta)),
    cancelar: vi.fn().mockImplementation(async () => servicio(delta, 'cancelado')),
  };
  const reloj: Reloj = { ahora: () => AHORA };
  const useCase = new CancelarServicioUseCase(repo as unknown as ServiciosRepositorio, reloj);
  const sinEscribir = () => expect(repo.cancelar).not.toHaveBeenCalled();
  return { repo, useCase, sinEscribir };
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
  describe('quién puede', () => {
    it('sin perfil de cliente → 403 y no consulta nada más', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarClientePorUsuario.mockResolvedValue(null);
      expect(await fallo(useCase.execute('u-1', 's-1'))).toBeInstanceOf(ForbiddenException);
      expect(repo.buscarDetalle).not.toHaveBeenCalled();
      sinEscribir();
    });

    it('con la identidad SIN verificar sí cancela (una persona siempre debe poder cancelar lo suyo)', async () => {
      const { repo, useCase } = preparar();
      const d = await useCase.execute('u-1', 's-1');
      expect(d.estado).toBe('cancelado');
      expect(repo.cancelar).toHaveBeenCalledTimes(1);
    });

    it('servicio ajeno o inexistente → 404 «Servicio no encontrado» y no escribe', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarDetalle.mockResolvedValue(null);
      const e = await fallo(useCase.execute('u-1', 'de-otro'));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e.message).toBe('Servicio no encontrado');
      expect(repo.buscarDetalle).toHaveBeenCalledWith('de-otro', 'cli-1');
      sinEscribir();
    });
  });

  describe('plazo (la regla es evaluarCancelacion)', () => {
    it.each([
      ['más de 2 h', 3 * MS_HORA],
      ['exactamente 2 h (inclusive)', 2 * MS_HORA],
      ['la hora ya pasó (vencida): sin cobro, se cancela', -MS_HORA],
      ['venció hace un día', -24 * MS_HORA],
    ])('%s → cancela', async (_caso, delta) => {
      const { repo, useCase } = preparar(delta);
      const d = await useCase.execute('u-1', 's-1');
      expect(d.estado).toBe('cancelado');
      expect(repo.cancelar).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['2 h menos 1 ms', 2 * MS_HORA - 1],
      ['faltan 30 minutos', MS_HORA / 2],
      ['justo ahora', 0],
    ])('%s → 409 con el mensaje del cargo y no escribe', async (_caso, delta) => {
      const { useCase, sinEscribir } = preparar(delta);
      const e = await fallo(useCase.execute('u-1', 's-1'));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe(MSG_PLAZO);
      sinEscribir();
    });
  });

  describe('estado', () => {
    it.each(['conductor_asignado', 'en_camino_recogida', 'en_lavadero', 'servicio_finalizado'])(
      'con estado «%s» → 409 «ya no se puede cancelar desde la app» y no escribe',
      async (estado) => {
        const { repo, useCase, sinEscribir } = preparar();
        repo.buscarDetalle.mockResolvedValue(servicio(48 * MS_HORA, estado));
        const e = await fallo(useCase.execute('u-1', 's-1'));
        expect(e).toBeInstanceOf(ConflictException);
        expect(e.message).toBe(MSG_ESTADO);
        sinEscribir();
      },
    );

    it('ya cancelado → devuelve el mismo servicio (200) sin escribir, aunque la hora esté en el plazo bloqueado', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarDetalle.mockResolvedValue(servicio(MS_HORA / 2, 'cancelado'));
      const d = await useCase.execute('u-1', 's-1');
      expect(d.estado).toBe('cancelado');
      expect(d).not.toHaveProperty('clienteId');
      sinEscribir();
    });
  });

  describe('el UPDATE', () => {
    it('lleva el servicio, el cliente, el usuario de la sesión como actor y la hora del servidor', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-42', 's-1');
      expect(repo.cancelar).toHaveBeenCalledWith({ id: 's-1', clienteId: 'cli-1', userId: 'u-42', ahora: AHORA });
    });

    it('cero filas y ahora está cancelado (la otra petición ganó) → éxito', async () => {
      const { repo, useCase } = preparar();
      repo.cancelar.mockResolvedValue(null);
      repo.buscarDetalle
        .mockResolvedValueOnce(servicio(48 * MS_HORA))
        .mockResolvedValueOnce(servicio(48 * MS_HORA, 'cancelado'));
      const d = await useCase.execute('u-1', 's-1');
      expect(d.estado).toBe('cancelado');
      expect(repo.buscarDetalle).toHaveBeenCalledTimes(2);
    });

    it('cero filas y el estado cambió a otro (por ejemplo, se asignó conductor) → 409', async () => {
      const { repo, useCase } = preparar();
      repo.cancelar.mockResolvedValue(null);
      repo.buscarDetalle
        .mockResolvedValueOnce(servicio(48 * MS_HORA))
        .mockResolvedValueOnce(servicio(48 * MS_HORA, 'conductor_asignado'));
      const e = await fallo(useCase.execute('u-1', 's-1'));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe(MSG_ESTADO);
    });

    it('cero filas y el servicio ya no aparece → 409', async () => {
      const { repo, useCase } = preparar();
      repo.cancelar.mockResolvedValue(null);
      repo.buscarDetalle.mockResolvedValueOnce(servicio(48 * MS_HORA)).mockResolvedValueOnce(null);
      expect(await fallo(useCase.execute('u-1', 's-1'))).toBeInstanceOf(ConflictException);
    });

    it('un error de la base se propaga (el filtro global responde 500 con mensaje fijo)', async () => {
      const { repo, useCase } = preparar();
      repo.cancelar.mockRejectedValue(new Error('No se pudo cancelar el servicio (código 57014)'));
      expect((await fallo(useCase.execute('u-1', 's-1'))).message).toContain('57014');
    });
  });

  describe('la respuesta', () => {
    it('devuelve el detalle cancelado, sin clienteId y con las acciones en falso', async () => {
      const { useCase } = preparar();
      const d = await useCase.execute('u-1', 's-1');
      expect(d).not.toHaveProperty('clienteId');
      expect(d.acciones.puedeEditar).toBe(false);
      expect(d.acciones.puedeCancelar).toBe(false);
    });
  });
});
