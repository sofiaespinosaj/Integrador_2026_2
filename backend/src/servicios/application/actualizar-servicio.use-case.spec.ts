import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Reloj } from '../domain/reloj.js';
import type { ServicioDetalleGuardado } from '../domain/servicio.js';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { ActualizarServicioUseCase } from './actualizar-servicio.use-case.js';

// «Ahora» = martes 14:10 en Colombia. La franja del jueves 8 de octubre a las 15:30 (20:30 UTC) es válida.
const AHORA = new Date('2026-10-06T19:10:00.000Z');
const MS_HORA = 3_600_000;
const HORA_NUEVA = '2026-10-08T20:30:00.000Z';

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
  notas: null,
  creadoAt: '2026-10-05T01:24:32.250Z',
});

function preparar() {
  const repo = {
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: true }),
    buscarDetalle: vi.fn().mockResolvedValue(servicio(48 * MS_HORA)),
    actualizar: vi.fn().mockImplementation(async () => ({ ...servicio(48 * MS_HORA), indicacionesAcceso: 'Timbre 2' })),
  };
  const reloj: Reloj = { ahora: () => AHORA };
  const useCase = new ActualizarServicioUseCase(repo as unknown as ServiciosRepositorio, reloj);
  const sinEscribir = () => expect(repo.actualizar).not.toHaveBeenCalled();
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

describe('ActualizarServicioUseCase', () => {
  describe('quién puede', () => {
    it('sin perfil de cliente → 403 y no consulta nada más', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarClientePorUsuario.mockResolvedValue(null);
      const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(repo.buscarDetalle).not.toHaveBeenCalled();
      sinEscribir();
    });

    it('con la identidad sin verificar → 403 (editar sí la exige)', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarClientePorUsuario.mockResolvedValue({ id: 'cli-1', identidadVerificada: false });
      const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.message).toBe('Verifica tu identidad para solicitar un servicio');
      expect(repo.buscarDetalle).not.toHaveBeenCalled();
      sinEscribir();
    });

    it('resuelve el cliente con el userId del token y busca el servicio de ESE cliente', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-42', 's-1', { indicacionesAcceso: 'x' });
      expect(repo.buscarClientePorUsuario).toHaveBeenCalledWith('u-42');
      expect(repo.buscarDetalle).toHaveBeenCalledWith('s-1', 'cli-1');
    });

    it('servicio ajeno o inexistente → 404 «Servicio no encontrado» y no escribe', async () => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarDetalle.mockResolvedValue(null);
      const e = await fallo(useCase.execute('u-1', 'de-otro', { indicacionesAcceso: 'x' }));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e.message).toBe('Servicio no encontrado');
      sinEscribir();
    });
  });

  describe('sin cambios', () => {
    it('un cuerpo vacío → 400 «Indica al menos un dato para modificar» y no consulta la base', async () => {
      const { repo, useCase } = preparar();
      const e = await fallo(useCase.execute('u-1', 's-1', {}));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('Indica al menos un dato para modificar');
      expect(repo.buscarClientePorUsuario).not.toHaveBeenCalled();
    });
  });

  describe('estado y plazo (409 «Este servicio ya no se puede editar»)', () => {
    it.each(['conductor_asignado', 'en_camino_recogida', 'cancelado', 'servicio_finalizado'])(
      'con estado «%s» → 409 y no escribe',
      async (estado) => {
        const { repo, useCase, sinEscribir } = preparar();
        repo.buscarDetalle.mockResolvedValue(servicio(48 * MS_HORA, estado));
        const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
        expect(e).toBeInstanceOf(ConflictException);
        expect(e.message).toBe('Este servicio ya no se puede editar');
        sinEscribir();
      },
    );

    it.each([
      ['2 h menos 1 ms', 2 * MS_HORA - 1],
      ['faltan 30 minutos', MS_HORA / 2],
      ['la hora ya pasó', -MS_HORA],
    ])('%s → 409 y no escribe', async (_caso, delta) => {
      const { repo, useCase, sinEscribir } = preparar();
      repo.buscarDetalle.mockResolvedValue(servicio(delta));
      const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe('Este servicio ya no se puede editar');
      sinEscribir();
    });

    it('con exactamente 2 h (inclusive) sí se edita', async () => {
      const { repo, useCase } = preparar();
      repo.buscarDetalle.mockResolvedValue(servicio(2 * MS_HORA));
      await useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' });
      expect(repo.actualizar).toHaveBeenCalledTimes(1);
    });
  });

  describe('la hora nueva', () => {
    it('cumple las reglas de creación → se guarda', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', { fechaHoraRecogida: HORA_NUEVA });
      expect(repo.actualizar.mock.calls[0][0].cambios).toEqual({ fechaHoraRecogida: HORA_NUEVA });
    });

    it.each([
      ['domingo', '2026-10-11T15:00:00.000Z'],
      ['fuera de horario (6:00)', '2026-10-08T11:00:00.000Z'],
      ['no es una franja exacta (15:45)', '2026-10-08T20:45:00.000Z'],
      ['con segundos', '2026-10-08T20:30:01.000Z'],
      ['pasada la última recogida (17:30)', '2026-10-08T22:30:00.000Z'],
      ['demasiado lejos (más de 14 días)', '2026-10-30T15:00:00.000Z'],
      ['con menos de 2 h desde ahora (15:30 hoy)', '2026-10-06T20:30:00.000Z'],
    ])('%s → 400 «La hora elegida ya no está disponible» y no escribe', async (_caso, hora) => {
      const { useCase, sinEscribir } = preparar();
      const e = await fallo(useCase.execute('u-1', 's-1', { fechaHoraRecogida: hora }));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('La hora elegida ya no está disponible. Elige otra');
      sinEscribir();
    });

    it('solo se valida si viene: cambiar las indicaciones no vuelve a validar la hora', async () => {
      const { repo, useCase } = preparar();
      // La hora actual (en 3 h) no es una franja válida para crear, pero no se está cambiando.
      repo.buscarDetalle.mockResolvedValue(servicio(3 * MS_HORA + 7_000));
      await useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' });
      expect(repo.actualizar).toHaveBeenCalledTimes(1);
    });
  });

  describe('el UPDATE', () => {
    it('lleva el cliente, el límite de edición (ahora + 2 h) y solo los cambios pedidos', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', {
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
        fechaHoraRecogida: HORA_NUEVA,
      });
      const datos = repo.actualizar.mock.calls[0][0];
      expect(datos.id).toBe('s-1');
      expect(datos.clienteId).toBe('cli-1');
      expect(datos.limiteEdicion).toEqual(new Date(AHORA.getTime() + 2 * MS_HORA));
      expect(datos.cambios).toEqual({
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
        fechaHoraRecogida: HORA_NUEVA,
      });
    });

    it.each([
      ['texto vacío', ''],
      ['nulo', null],
    ])('indicaciones con %s → se borran (nulo)', async (_caso, valor) => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', { indicacionesAcceso: valor });
      expect(repo.actualizar.mock.calls[0][0].cambios).toEqual({ indicacionesAcceso: null });
    });

    it('con notas válidas → propaga notas al repositorio (HUM4)', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', { notas: 'Cuidado con retrovisor derecho' });
      expect(repo.actualizar.mock.calls[0][0].cambios).toEqual({ notas: 'Cuidado con retrovisor derecho' });
    });

    it.each([
      ['texto vacío', ''],
      ['nulo', null],
    ])('notas con %s → se borran (nulo) (HUM4)', async (_caso, valor) => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', { notas: valor });
      expect(repo.actualizar.mock.calls[0][0].cambios).toEqual({ notas: null });
    });

    it('nunca manda precio, estado, vehículo ni tipo de lavado', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' });
      const texto = JSON.stringify(repo.actualizar.mock.calls[0][0]);
      for (const prohibido of ['precio', 'estado', 'vehiculo', 'tipoLavado']) expect(texto).not.toContain(prohibido);
    });

    it('cero filas (cambió el estado o el plazo entre la lectura y la escritura) → 409', async () => {
      const { repo, useCase } = preparar();
      repo.actualizar.mockResolvedValue(null);
      const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe('Este servicio ya no se puede editar');
    });

    it('un error de la base se propaga (el filtro global responde 500 con mensaje fijo)', async () => {
      const { repo, useCase } = preparar();
      repo.actualizar.mockRejectedValue(new Error('No se pudo actualizar el servicio (código 57014)'));
      const e = await fallo(useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' }));
      expect(e.message).toContain('57014');
    });
  });

  describe('la respuesta', () => {
    it('devuelve el detalle actualizado con las acciones recalculadas y sin clienteId', async () => {
      const { repo, useCase } = preparar();
      repo.actualizar.mockResolvedValue({ ...servicio(48 * MS_HORA), indicacionesAcceso: 'Timbre 2' });
      const d = await useCase.execute('u-1', 's-1', { indicacionesAcceso: 'Timbre 2' });
      expect(d.indicacionesAcceso).toBe('Timbre 2');
      expect(d).not.toHaveProperty('clienteId');
      expect(d.acciones).toEqual({ puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null });
    });

    it('si la nueva hora queda dentro de las 2 h, ya no se edita (cancelar solo depende del estado: HU29)', async () => {
      // No ocurre por la regla de la hora nueva, pero las acciones siempre salen del reloj del servidor.
      const { repo, useCase } = preparar();
      repo.actualizar.mockResolvedValue(servicio(MS_HORA));
      const d = await useCase.execute('u-1', 's-1', { indicacionesAcceso: 'x' });
      expect(d.acciones.puedeEditar).toBe(false);
      expect(d.acciones.puedeCancelar).toBe(true);
    });
  });
});
