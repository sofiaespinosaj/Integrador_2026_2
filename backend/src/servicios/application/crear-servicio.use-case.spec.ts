import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Reloj } from '../domain/reloj.js';
import { MENSAJE_FUERA_DE_COBERTURA } from '../domain/cobertura-manizales.js';
import type { ServicioGuardado, SolicitudNuevoServicio } from '../domain/servicio.js';
import {
  IdDuplicadoError,
  TipoLavadoNoDisponibleError,
  type ServiciosRepositorio,
} from '../domain/servicios.repositorio.js';
import { CrearServicioUseCase } from './crear-servicio.use-case.js';

// «Ahora» = martes 14:10 en Colombia; la franja del miércoles 07:00 es válida.
const AHORA = new Date('2026-10-06T19:10:00.000Z');

const SOLICITUD: SolicitudNuevoServicio = {
  id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
  tipoLavadoId: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca',
  vehiculoId: '11111111-1111-4111-8111-111111111111',
  direccion: 'Cra 23 # 45-12, torre 2',
  latitud: 5.0703,
  longitud: -75.5138,
  fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
  indicacionesAcceso: 'Llaves en portería',
};

const guardado = (clienteId = 'cli-1'): ServicioGuardado => ({
  id: SOLICITUD.id,
  estado: 'solicitado',
  clienteId,
  tipoLavado: { id: SOLICITUD.tipoLavadoId, nombre: 'Estándar' },
  precio: 45000,
  vehiculoId: SOLICITUD.vehiculoId,
  direccion: SOLICITUD.direccion,
  latitud: SOLICITUD.latitud,
  longitud: SOLICITUD.longitud,
  fechaHoraRecogida: SOLICITUD.fechaHoraRecogida,
  indicacionesAcceso: 'Llaves en portería',
  creadoAt: '2026-10-06T19:10:04.120Z',
});

// Repositorio simulado: por defecto el camino feliz (cliente verificado, id nuevo, todo válido).
function preparar() {
  const repo = {
    buscarClientePorUsuario: vi.fn().mockResolvedValue({ id: 'cli-1', identidadVerificada: true }),
    buscarPorId: vi.fn().mockResolvedValue(null),
    vehiculoEsDelCliente: vi.fn().mockResolvedValue(true),
    tipoLavadoActivo: vi.fn().mockResolvedValue(true),
    contarActivas: vi.fn().mockResolvedValue(0),
    crear: vi.fn().mockResolvedValue(guardado()),
  };
  const reloj: Reloj = { ahora: () => AHORA };
  const useCase = new CrearServicioUseCase(repo as unknown as ServiciosRepositorio, reloj);
  const reglasNoConsultadas = () => {
    expect(repo.vehiculoEsDelCliente).not.toHaveBeenCalled();
    expect(repo.tipoLavadoActivo).not.toHaveBeenCalled();
    expect(repo.contarActivas).not.toHaveBeenCalled();
    expect(repo.crear).not.toHaveBeenCalled();
  };
  return { repo, useCase, reglasNoConsultadas };
}

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error;
  }
  throw new Error('Se esperaba un error');
};

describe('CrearServicioUseCase', () => {
  describe('cliente e identidad', () => {
    it('sin perfil de cliente → 403 «Verifica tu identidad…» y no consulta nada más', async () => {
      const { repo, useCase, reglasNoConsultadas } = preparar();
      repo.buscarClientePorUsuario.mockResolvedValue(null);
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.message).toBe('Verifica tu identidad para solicitar un servicio');
      expect(repo.buscarPorId).not.toHaveBeenCalled();
      reglasNoConsultadas();
    });

    it('con identidad sin verificar → 403 y no consulta nada más', async () => {
      const { repo, useCase, reglasNoConsultadas } = preparar();
      repo.buscarClientePorUsuario.mockResolvedValue({ id: 'cli-1', identidadVerificada: false });
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(repo.buscarPorId).not.toHaveBeenCalled();
      reglasNoConsultadas();
    });

    it('resuelve el cliente con el userId del token', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-42', SOLICITUD);
      expect(repo.buscarClientePorUsuario).toHaveBeenCalledWith('u-42');
    });
  });

  describe('idempotencia (el identificador se busca primero)', () => {
    it('existe y es del mismo cliente → devuelve ese servicio sin el clienteId y creado = false', async () => {
      const { repo, useCase } = preparar();
      repo.buscarPorId.mockResolvedValue(guardado('cli-1'));
      const r = await useCase.execute('u-1', SOLICITUD);
      expect(r.creado).toBe(false);
      expect(r.servicio.id).toBe(SOLICITUD.id);
      expect(r.servicio).not.toHaveProperty('clienteId');
      expect(repo.crear).not.toHaveBeenCalled();
    });

    it('…aunque el cliente ya tenga el máximo de solicitudes activas', async () => {
      const { repo, useCase } = preparar();
      repo.buscarPorId.mockResolvedValue(guardado('cli-1'));
      repo.contarActivas.mockResolvedValue(3);
      expect((await useCase.execute('u-1', SOLICITUD)).creado).toBe(false);
      expect(repo.contarActivas).not.toHaveBeenCalled();
    });

    it('…aunque la hora ya no cumpla el plazo ni el horario (reintento tardío)', async () => {
      const { repo, useCase } = preparar();
      repo.buscarPorId.mockResolvedValue(guardado('cli-1'));
      const tardia = { ...SOLICITUD, fechaHoraRecogida: '2026-10-06T12:00:00.000Z' };
      expect((await useCase.execute('u-1', tardia)).creado).toBe(false);
    });

    it('…aunque el vehículo ya no exista o el tipo esté inactivo', async () => {
      const { repo, useCase, reglasNoConsultadas } = preparar();
      repo.buscarPorId.mockResolvedValue(guardado('cli-1'));
      repo.vehiculoEsDelCliente.mockResolvedValue(false);
      repo.tipoLavadoActivo.mockResolvedValue(false);
      expect((await useCase.execute('u-1', SOLICITUD)).creado).toBe(false);
      reglasNoConsultadas();
    });

    it('existe y es de OTRO cliente → 409 genérico, sin revelar que existe', async () => {
      const { repo, useCase, reglasNoConsultadas } = preparar();
      repo.buscarPorId.mockResolvedValue(guardado('cli-OTRO'));
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe('No se pudo crear la solicitud. Intenta de nuevo');
      expect(e.message).not.toMatch(/existe|otro|ajen/i);
      reglasNoConsultadas();
    });

    it('si no existe se aplican las demás reglas (límite alcanzado → 409)', async () => {
      const { repo, useCase } = preparar();
      repo.contarActivas.mockResolvedValue(3);
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe('Ya tienes 3 solicitudes activas. Espera a que termine alguna para pedir otra');
      expect(repo.crear).not.toHaveBeenCalled();
    });
  });

  describe('reglas de una solicitud nueva', () => {
    it('vehículo ajeno e inexistente → la misma respuesta 404', async () => {
      const { repo, useCase } = preparar();
      repo.vehiculoEsDelCliente.mockResolvedValue(false);
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e.message).toBe('No encontramos ese vehículo');
      expect(repo.vehiculoEsDelCliente).toHaveBeenCalledWith(SOLICITUD.vehiculoId, 'cli-1');
      expect(repo.crear).not.toHaveBeenCalled();
    });

    it('tipo de lavado inactivo o inexistente → 400 con mensaje claro', async () => {
      const { repo, useCase } = preparar();
      repo.tipoLavadoActivo.mockResolvedValue(false);
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('El tipo de lavado no existe o no está disponible');
      expect(repo.crear).not.toHaveBeenCalled();
    });

    it.each([
      ['falta el plazo de 2 horas', '2026-10-06T21:00:00.000Z'],
      ['domingo', '2026-10-11T15:00:00.000Z'],
      ['fuera del horario (17:30)', '2026-10-07T22:30:00.000Z'],
      ['franja con milisegundos', '2026-10-07T12:00:00.500Z'],
      ['más allá de 14 días', '2026-10-21T15:00:00.000Z'],
    ])('hora inválida (%s) → 400 «La hora elegida ya no está disponible. Elige otra»', async (_nombre, fecha) => {
      const { repo, useCase } = preparar();
      const e = await fallo(useCase.execute('u-1', { ...SOLICITUD, fechaHoraRecogida: fecha }));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('La hora elegida ya no está disponible. Elige otra');
      expect(repo.crear).not.toHaveBeenCalled();
    });

    it('con 2 activas todavía puede crear; con 3 no', async () => {
      const { repo, useCase } = preparar();
      repo.contarActivas.mockResolvedValue(2);
      expect((await useCase.execute('u-1', SOLICITUD)).creado).toBe(true);
    });

    describe('HU14 — cobertura estricta de Manizales', () => {
      it('rechaza coordenadas fuera de Manizales (ej. Pereira) con 400 y mensaje reglamentario', async () => {
        const { repo, useCase } = preparar();
        const e = await fallo(
          useCase.execute('u-1', {
            ...SOLICITUD,
            latitud: 4.8133,
            longitud: -75.6961,
          }),
        );
        expect(e).toBeInstanceOf(BadRequestException);
        expect(e.message).toBe(MENSAJE_FUERA_DE_COBERTURA);
        expect(repo.contarActivas).not.toHaveBeenCalled();
        expect(repo.crear).not.toHaveBeenCalled();
      });

      it('rechaza coordenadas de Bogotá con 400', async () => {
        const { useCase } = preparar();
        const e = await fallo(
          useCase.execute('u-1', {
            ...SOLICITUD,
            latitud: 4.6097,
            longitud: -74.0817,
          }),
        );
        expect(e).toBeInstanceOf(BadRequestException);
        expect(e.message).toBe(MENSAJE_FUERA_DE_COBERTURA);
      });

      it('acepta coordenadas válidas dentro de Manizales (ej. El Cable)', async () => {
        const { repo, useCase } = preparar();
        const resultado = await useCase.execute('u-1', {
          ...SOLICITUD,
          latitud: 5.056,
          longitud: -75.489,
        });
        expect(resultado.creado).toBe(true);
        expect(repo.crear).toHaveBeenCalledTimes(1);
      });
    });

    it('orden: vehículo → tipo → hora → límite (el primero que falla manda)', async () => {
      const { repo, useCase } = preparar();
      repo.vehiculoEsDelCliente.mockResolvedValue(false);
      repo.tipoLavadoActivo.mockResolvedValue(false);
      repo.contarActivas.mockResolvedValue(3);
      expect(await fallo(useCase.execute('u-1', { ...SOLICITUD, fechaHoraRecogida: '2026-10-11T15:00:00.000Z' }))).toBeInstanceOf(
        NotFoundException,
      );
      repo.vehiculoEsDelCliente.mockResolvedValue(true);
      expect(await fallo(useCase.execute('u-1', { ...SOLICITUD, fechaHoraRecogida: '2026-10-11T15:00:00.000Z' }))).toBeInstanceOf(
        BadRequestException,
      );
      repo.tipoLavadoActivo.mockResolvedValue(true);
      const e = await fallo(useCase.execute('u-1', { ...SOLICITUD, fechaHoraRecogida: '2026-10-11T15:00:00.000Z' }));
      expect(e.message).toBe('La hora elegida ya no está disponible. Elige otra');
      const f = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(f).toBeInstanceOf(ConflictException);
    });
  });

  describe('creación', () => {
    it('crea con los datos de la solicitud, el cliente resuelto y SIN precio; creado = true', async () => {
      const { repo, useCase } = preparar();
      const r = await useCase.execute('u-1', SOLICITUD);
      expect(repo.crear).toHaveBeenCalledTimes(1);
      const datos = repo.crear.mock.calls[0][0] as Record<string, unknown>;
      expect(datos).toEqual({
        id: SOLICITUD.id,
        clienteId: 'cli-1',
        vehiculoId: SOLICITUD.vehiculoId,
        tipoLavadoId: SOLICITUD.tipoLavadoId,
        fechaHoraRecogida: SOLICITUD.fechaHoraRecogida,
        direccion: SOLICITUD.direccion,
        latitud: SOLICITUD.latitud,
        longitud: SOLICITUD.longitud,
        indicacionesAcceso: 'Llaves en portería',
        notas: null,
      });
      expect(datos).not.toHaveProperty('precio');
      expect(datos).not.toHaveProperty('estado');
      expect(r.creado).toBe(true);
      expect(r.servicio.precio).toBe(45000);
      expect(r.servicio.estado).toBe('solicitado');
      expect(r.servicio).not.toHaveProperty('clienteId');
    });

    it('sin indicaciones envía null', async () => {
      const { repo, useCase } = preparar();
      const { indicacionesAcceso: _omitida, ...sin } = SOLICITUD;
      await useCase.execute('u-1', sin);
      expect((repo.crear.mock.calls[0][0] as { indicacionesAcceso: unknown }).indicacionesAcceso).toBeNull();
    });

    it('con notas transmite notas al repositorio (HUM4)', async () => {
      const { repo, useCase } = preparar();
      const conNotas = { ...SOLICITUD, notas: 'Cuidado con retrovisor derecho' };
      await useCase.execute('u-1', conNotas);
      expect((repo.crear.mock.calls[0][0] as { notas: unknown }).notas).toBe('Cuidado con retrovisor derecho');
    });

    it('sin notas envía null (HUM4)', async () => {
      const { repo, useCase } = preparar();
      await useCase.execute('u-1', SOLICITUD);
      expect((repo.crear.mock.calls[0][0] as { notas: unknown }).notas).toBeNull();
    });

    it('con lavaderoId transmite lavaderoId al repositorio', async () => {
      const { repo, useCase } = preparar();
      const conLavadero = { ...SOLICITUD, lavaderoId: 'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d' };
      await useCase.execute('u-1', conLavadero);
      expect((repo.crear.mock.calls[0][0] as { lavaderoId: unknown }).lavaderoId).toBe(
        'a1b2c3d4-e5f6-4a5b-8c7d-9e0f1a2b3c4d',
      );
    });

    it('clave duplicada del mismo cliente (dos envíos a la vez) → 200 con ese servicio', async () => {
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new IdDuplicadoError());
      repo.buscarPorId.mockResolvedValueOnce(null).mockResolvedValueOnce(guardado('cli-1'));
      const r = await useCase.execute('u-1', SOLICITUD);
      expect(r.creado).toBe(false);
      expect(r.servicio.id).toBe(SOLICITUD.id);
    });

    it('clave duplicada de otro cliente → 409 genérico', async () => {
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new IdDuplicadoError());
      repo.buscarPorId.mockResolvedValueOnce(null).mockResolvedValueOnce(guardado('cli-OTRO'));
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.message).toBe('No se pudo crear la solicitud. Intenta de nuevo');
    });

    it('clave duplicada pero el servicio ya no aparece → 500 con mensaje fijo', async () => {
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new IdDuplicadoError());
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(InternalServerErrorException);
    });

    it('el trigger de precio rechaza el tipo (se desactivó a último momento) → 400 con el mismo mensaje', async () => {
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new TipoLavadoNoDisponibleError());
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('El tipo de lavado no existe o no está disponible');
    });
  });

  describe('errores inesperados', () => {
    it('al crear → 500 «No pudimos crear tu solicitud. Intenta de nuevo»', async () => {
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new Error('No se pudo crear el servicio (código 23502)'));
      const e = await fallo(useCase.execute('u-1', SOLICITUD));
      expect(e).toBeInstanceOf(InternalServerErrorException);
      expect(e.message).toBe('No pudimos crear tu solicitud. Intenta de nuevo');
    });

    it.each(['buscarClientePorUsuario', 'buscarPorId', 'vehiculoEsDelCliente', 'tipoLavadoActivo', 'contarActivas'] as const)(
      'si falla %s → 500 con el mismo mensaje fijo',
      async (metodo) => {
        const { repo, useCase } = preparar();
        repo[metodo].mockRejectedValue(new Error('boom'));
        const e = await fallo(useCase.execute('u-1', SOLICITUD));
        expect(e).toBeInstanceOf(InternalServerErrorException);
        expect(e.message).toBe('No pudimos crear tu solicitud. Intenta de nuevo');
      },
    );
  });

  describe('privacidad en los registros', () => {
    const espiar = () => ({
      log: vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined),
      error: vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
      warn: vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
      debug: vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined),
    });
    const contenido = (e: ReturnType<typeof espiar>) =>
      Object.values(e)
        .flatMap((s) => s.mock.calls.flat())
        .join(' | ');
    const PROHIBIDOS = ['Cra 23', 'torre 2', '5.0703', '-75.5138', 'Llaves en portería'];

    afterEach(() => vi.restoreAllMocks());

    it('al crear solo registra identificadores', async () => {
      const espias = espiar();
      const { useCase } = preparar();
      await useCase.execute('u-1', SOLICITUD);
      const texto = contenido(espias);
      expect(texto).toContain(SOLICITUD.id);
      for (const dato of PROHIBIDOS) expect(texto).not.toContain(dato);
    });

    it('en un error inesperado tampoco registra la dirección, las coordenadas ni las indicaciones', async () => {
      const espias = espiar();
      const { repo, useCase } = preparar();
      repo.crear.mockRejectedValue(new Error(`falló con ${SOLICITUD.direccion} ${SOLICITUD.latitud} ${SOLICITUD.indicacionesAcceso}`));
      await fallo(useCase.execute('u-1', SOLICITUD));
      const texto = contenido(espias);
      expect(texto).toContain(SOLICITUD.id);
      for (const dato of PROHIBIDOS) expect(texto).not.toContain(dato);
    });
  });
});
