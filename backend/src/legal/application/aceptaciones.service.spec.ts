import { BadRequestException, NotFoundException } from '@nestjs/common';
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
      });
    });

    it('aceptó la vigente: aceptada true', async () => {
      const { service } = servicioCon([acepto('servicio', '1.0')]);
      await expect(service.estado('u1', 'cliente', 'servicio')).resolves.toEqual({
        aceptada: true,
        versionVigente: '1.0',
        versionAceptada: '1.0',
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
      });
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
});
