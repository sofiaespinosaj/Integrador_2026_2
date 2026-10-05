import { BadRequestException, ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { Aceptacion, Documento, TipoDocumento } from '../domain/documento.js';
import type { AceptacionesRepository } from './aceptaciones.repository.js';
import { AceptacionesService } from './aceptaciones.service.js';
import type { DocumentosRepository } from './documentos.repository.js';

const doc = (tipo: TipoDocumento, version: string): Documento => ({
  tipo,
  slug: `${tipo}-slug`,
  titulo: `Título ${tipo}`,
  version,
  vigenteDesde: '2026-10-01',
});

const VIGENTES: Partial<Record<TipoDocumento, Documento>> = {
  terminos: doc('terminos', '2.0'),
  privacidad: doc('privacidad', '2.0'),
  terminos_conductor: doc('terminos_conductor', '1.0'),
  antecedentes: doc('antecedentes', '1.0'),
  servicio: doc('servicio', '1.0'),
};

const acepto = (tipo: Aceptacion['tipo'], version: string, aceptadoAt = '2026-09-01T00:00:00Z'): Aceptacion => ({
  tipo,
  version,
  aceptadoAt,
});

function reposFalsos(aceptadas: Aceptacion[] = []) {
  const documentos = {
    vigentePorTipo: vi.fn(async (tipo: TipoDocumento) => VIGENTES[tipo] ?? null),
  };
  const aceptaciones = {
    deUsuario: vi.fn().mockResolvedValue(aceptadas),
    registrar: vi.fn(async (_token: string, _user: string, tipo: Aceptacion['tipo'], version: string) =>
      acepto(tipo, version, '2026-09-30T12:00:00Z'),
    ),
  };
  return { documentos, aceptaciones };
}

function servicioCon(aceptadas: Aceptacion[] = []) {
  const repos = reposFalsos(aceptadas);
  const service = new AceptacionesService(
    repos.documentos as unknown as DocumentosRepository,
    repos.aceptaciones as unknown as AceptacionesRepository,
  );
  return { service, ...repos };
}

describe('AceptacionesService', () => {
  describe('estado (RF-30)', () => {
    it('nunca aceptó: aceptada false y versionAceptada null', async () => {
      const { service } = servicioCon();
      await expect(service.estado('u1', 'cliente', 'servicio')).resolves.toEqual({
        aceptada: false,
        versionVigente: '1.0',
        versionAceptada: null,
        aceptadoAt: null,
      });
    });

    it('aceptó la vigente: aceptada true', async () => {
      const { service } = servicioCon([acepto('servicio', '1.0', '2026-10-05T15:04:05.000Z')]);
      await expect(service.estado('u1', 'cliente', 'servicio')).resolves.toEqual({
        aceptada: true,
        versionVigente: '1.0',
        versionAceptada: '1.0',
        aceptadoAt: '2026-10-05T15:04:05.000Z',
      });
    });

    it('aceptó una versión anterior: aceptada false y devuelve la última aceptada', async () => {
      const { service } = servicioCon([
        acepto('terminos', '1.0', '2026-01-01T00:00:00Z'),
        acepto('terminos', '1.5', '2026-05-01T00:00:00Z'),
        acepto('privacidad', '2.0'),
      ]);
      await expect(service.estado('u1', 'cliente', 'terminos')).resolves.toEqual({
        aceptada: false,
        versionVigente: '2.0',
        versionAceptada: '1.5',
        // Solo cuenta la fecha de la versión vigente: aceptó la 1.5, no la 2.0.
        aceptadoAt: null,
      });
    });

    it('aceptadoAt es el de la versión vigente aunque haya aceptado antes una anterior', async () => {
      const { service } = servicioCon([
        acepto('terminos', '1.5', '2026-05-01T00:00:00Z'),
        acepto('terminos', '2.0', '2026-10-01T09:00:00Z'),
      ]);
      const estado = await service.estado('u1', 'cliente', 'terminos');
      expect(estado.aceptada).toBe(true);
      expect(estado.aceptadoAt).toBe('2026-10-01T09:00:00Z');
    });

    it('aceptadoAt no toma la fecha de otro tipo de documento', async () => {
      const { service } = servicioCon([acepto('privacidad', '2.0', '2026-10-01T09:00:00Z')]);
      expect((await service.estado('u1', 'cliente', 'servicio')).aceptadoAt).toBeNull();
    });

    it.each([
      ['cliente', 'terminos_conductor'],
      ['cliente', 'antecedentes'],
      ['conductor', 'terminos'],
      ['conductor', 'servicio'],
      ['admin', 'terminos'],
      ['cliente', 'aviso'],
    ] as const)('400 si %s consulta %s (RF-32)', async (rol, tipo) => {
      const { service } = servicioCon();
      await expect(service.estado('u1', rol, tipo)).rejects.toThrow(BadRequestException);
      await expect(service.estado('u1', rol, tipo)).rejects.toThrow('Ese documento no aplica para tu cuenta');
    });

    it('404 si el documento no tiene versión vigente', async () => {
      const { service } = servicioCon();
      await expect(service.estado('u1', 'cliente', 'biometria')).rejects.toThrow(NotFoundException);
    });
  });

  describe('aceptar (RF-31 a RF-33)', () => {
    it('registra la versión vigente que pone el servidor, con el token de la persona', async () => {
      const { service, aceptaciones } = servicioCon();
      await expect(service.aceptar('token', 'u1', 'cliente', 'servicio')).resolves.toEqual(
        acepto('servicio', '1.0', '2026-09-30T12:00:00Z'),
      );
      expect(aceptaciones.registrar).toHaveBeenCalledWith('token', 'u1', 'servicio', '1.0');
    });

    it('aceptar dos veces delega las dos en el repositorio, que es idempotente', async () => {
      const { service, aceptaciones } = servicioCon();
      await service.aceptar('token', 'u1', 'cliente', 'servicio');
      await service.aceptar('token', 'u1', 'cliente', 'servicio');
      expect(aceptaciones.registrar).toHaveBeenCalledTimes(2);
      expect(aceptaciones.registrar).toHaveBeenNthCalledWith(2, 'token', 'u1', 'servicio', '1.0');
    });

    it('400 sin registrar nada si el tipo no aplica al rol', async () => {
      const { service, aceptaciones } = servicioCon();
      await expect(service.aceptar('token', 'u1', 'cliente', 'terminos_conductor')).rejects.toThrow(
        BadRequestException,
      );
      expect(aceptaciones.registrar).not.toHaveBeenCalled();
    });

    it('404 sin registrar nada si no hay versión vigente', async () => {
      const { service, aceptaciones } = servicioCon();
      await expect(service.aceptar('token', 'u1', 'conductor', 'biometria')).rejects.toThrow(NotFoundException);
      expect(aceptaciones.registrar).not.toHaveBeenCalled();
    });

    describe('con la versión que la persona vio (opcional, HU28 RF-27 y RF-28)', () => {
      it('sin versión (undefined o ausente): registra la vigente, como siempre (los flujos que no la envían no cambian)', async () => {
        for (const llamada of [
          (svc: AceptacionesService) => svc.aceptar('token', 'u1', 'cliente', 'servicio'),
          (svc: AceptacionesService) => svc.aceptar('token', 'u1', 'cliente', 'servicio', undefined),
        ]) {
          const { service, aceptaciones } = servicioCon();
          await llamada(service);
          expect(aceptaciones.registrar).toHaveBeenCalledWith('token', 'u1', 'servicio', '1.0');
        }
      });

      it('con la versión vigente: registra (siempre la vigente que decide el servidor)', async () => {
        const { service, aceptaciones } = servicioCon();
        await expect(service.aceptar('token', 'u1', 'cliente', 'servicio', '1.0')).resolves.toEqual(
          acepto('servicio', '1.0', '2026-09-30T12:00:00Z'),
        );
        expect(aceptaciones.registrar).toHaveBeenCalledWith('token', 'u1', 'servicio', '1.0');
      });

      it('con una versión distinta de la vigente: 409 con código y NO registra nada', async () => {
        const { service, aceptaciones } = servicioCon();
        const intento = service.aceptar('token', 'u1', 'cliente', 'servicio', '0.9');
        await expect(intento).rejects.toThrow(ConflictException);
        await expect(intento).rejects.toMatchObject({
          response: {
            message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
            code: 'VERSION_NO_VIGENTE',
          },
        });
        expect(aceptaciones.registrar).not.toHaveBeenCalled();
      });

      it('el 409 no invalida la caché de pendientes de la persona (no se registró nada)', async () => {
        const { service, aceptaciones } = servicioCon();
        await service.tiposPendientes('u1', 'cliente');
        await service.aceptar('token', 'u1', 'cliente', 'servicio', '0.9').catch(() => undefined);
        await service.tiposPendientes('u1', 'cliente');
        expect(aceptaciones.deUsuario).toHaveBeenCalledTimes(1);
      });

      it('un tipo que no aplica al rol sigue siendo 400, con o sin versión', async () => {
        const { service, aceptaciones } = servicioCon();
        await expect(service.aceptar('token', 'u1', 'cliente', 'terminos_conductor', '1.0')).rejects.toThrow(
          BadRequestException,
        );
        expect(aceptaciones.registrar).not.toHaveBeenCalled();
      });
    });
  });

  describe('pendientes (RF-12)', () => {
    it('cliente con versiones viejas: pendientes los del registro, sin servicio ni biometria', async () => {
      const { service } = servicioCon([acepto('terminos', '1.0'), acepto('privacidad', '2.0')]);
      await expect(service.pendientes('u1', 'cliente')).resolves.toEqual([
        {
          tipo: 'terminos',
          slug: 'terminos-slug',
          titulo: 'Título terminos',
          versionVigente: '2.0',
          versionAceptada: '1.0',
        },
      ]);
    });

    it('conductor sin aceptaciones: sus tres documentos del registro', async () => {
      const { service } = servicioCon();
      const pendientes = await service.pendientes('u1', 'conductor');
      expect(pendientes.map((p) => p.tipo)).toEqual(['terminos_conductor', 'privacidad', 'antecedentes']);
      expect(pendientes.every((p) => p.versionAceptada === null)).toBe(true);
    });

    it('todo aceptado: lista vacía', async () => {
      const { service } = servicioCon([acepto('terminos', '2.0'), acepto('privacidad', '2.0')]);
      await expect(service.pendientes('u1', 'cliente')).resolves.toEqual([]);
    });

    it('admin no tiene documentos de registro: lista vacía', async () => {
      const { service } = servicioCon();
      await expect(service.pendientes('u1', 'admin')).resolves.toEqual([]);
    });
  });

  describe('prepararAlta (RF-09, RF-11)', () => {
    it('cliente con sus 2 documentos: devuelve las versiones vigentes, en el orden del registro', async () => {
      const { service } = servicioCon();
      const docs = await service.prepararAlta('cliente', ['privacidad', 'terminos']);
      expect(docs.map((d) => `${d.tipo} ${d.version}`)).toEqual(['terminos 2.0', 'privacidad 2.0']);
    });

    it('conductor con sus 3 documentos', async () => {
      const { service } = servicioCon();
      const docs = await service.prepararAlta('conductor', ['terminos_conductor', 'privacidad', 'antecedentes']);
      expect(docs.map((d) => d.tipo)).toEqual(['terminos_conductor', 'privacidad', 'antecedentes']);
    });

    it.each([
      ['cliente', ['terminos'], 'Debes aceptar la política de tratamiento de datos personales'],
      ['cliente', [], 'Debes aceptar los términos y condiciones'],
      ['conductor', ['terminos', 'privacidad', 'antecedentes'], 'Debes aceptar los términos y condiciones para conductores'],
      ['conductor', ['terminos_conductor', 'privacidad'], 'Debes aceptar la autorización de consulta de antecedentes'],
      ['cliente', ['terminos', 'privacidad', 'servicio'], 'Ese documento no aplica para tu cuenta'],
      ['cliente', ['terminos', 'privacidad', 'biometria'], 'Ese documento no aplica para tu cuenta'],
    ] as const)('400 para %s con %j', async (rol, aceptaciones, mensaje) => {
      const { service, documentos } = servicioCon();
      const intento = service.prepararAlta(rol, [...aceptaciones]);
      await expect(intento).rejects.toThrow(BadRequestException);
      await expect(intento).rejects.toThrow(mensaje);
      expect(documentos.vigentePorTipo).not.toHaveBeenCalled();
    });

    it('500 si un documento del registro no tiene versión vigente', async () => {
      const { service, documentos } = servicioCon();
      documentos.vigentePorTipo.mockResolvedValueOnce(null);
      await expect(service.prepararAlta('cliente', ['terminos', 'privacidad'])).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('registrarEnAlta (RF-10)', () => {
    it('registra cada documento con su versión y el token de la persona', async () => {
      const { service, aceptaciones } = servicioCon();
      await service.registrarEnAlta('token', 'u1', [VIGENTES.terminos!, VIGENTES.privacidad!]);
      expect(aceptaciones.registrar.mock.calls).toEqual([
        ['token', 'u1', 'terminos', '2.0'],
        ['token', 'u1', 'privacidad', '2.0'],
      ]);
    });
  });

  describe('tiposPendientes (caché de PoliticasGuard, DD-3)', () => {
    afterEach(() => vi.useRealTimers());

    it('usa la caché durante 60 s y consulta de nuevo después', async () => {
      vi.useFakeTimers();
      const { service, aceptaciones } = servicioCon();
      await expect(service.tiposPendientes('u1', 'cliente')).resolves.toEqual(['terminos', 'privacidad']);
      await service.tiposPendientes('u1', 'cliente');
      expect(aceptaciones.deUsuario).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_001);
      await service.tiposPendientes('u1', 'cliente');
      expect(aceptaciones.deUsuario).toHaveBeenCalledTimes(2);
    });

    it('la caché es por persona', async () => {
      const { service, aceptaciones } = servicioCon();
      await service.tiposPendientes('u1', 'cliente');
      await service.tiposPendientes('u2', 'cliente');
      expect(aceptaciones.deUsuario).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['aceptar', (s: AceptacionesService) => s.aceptar('token', 'u1', 'cliente', 'terminos')],
      ['registrarEnAlta', (s: AceptacionesService) => s.registrarEnAlta('token', 'u1', [VIGENTES.terminos!])],
    ] as const)('%s invalida la caché de esa persona', async (_caso, accion) => {
      const { service, aceptaciones } = servicioCon();
      await service.tiposPendientes('u1', 'cliente');
      await accion(service);
      await service.tiposPendientes('u1', 'cliente');
      expect(aceptaciones.deUsuario).toHaveBeenCalledTimes(2);
    });
  });
});
