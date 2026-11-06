import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CODIGO_VERSION_NO_VIGENTE } from '../domain/codigos.js';
import type { Aceptacion, Documento, TipoDocumento } from '../domain/documento.js';
import type { AceptacionesRepository } from './aceptaciones.repository.js';
import { AceptacionesService } from './aceptaciones.service.js';
import type { DocumentosRepository } from './documentos.repository.js';

// HU45: el tipo «chat» se acepta de forma contextual, no al iniciar sesión.
const doc = (tipo: TipoDocumento, version: string): Documento => ({
  tipo,
  slug: `${tipo}-slug`,
  titulo: `Título ${tipo}`,
  version,
  vigenteDesde: '2026-11-05',
});

const acepto = (tipo: Aceptacion['tipo'], version: string): Aceptacion => ({
  tipo,
  version,
  aceptadoAt: '2026-11-05T12:00:00Z',
});

function servicioCon(vigentes: Partial<Record<TipoDocumento, Documento>>, aceptadas: Aceptacion[] = []) {
  const documentos = { vigentePorTipo: vi.fn(async (tipo: TipoDocumento) => vigentes[tipo] ?? null) };
  const aceptaciones = {
    deUsuario: vi.fn().mockResolvedValue(aceptadas),
    registrar: vi.fn(async (_t: string, _u: string, tipo: Aceptacion['tipo'], version: string) => acepto(tipo, version)),
  };
  const service = new AceptacionesService(
    documentos as unknown as DocumentosRepository,
    aceptaciones as unknown as AceptacionesRepository,
  );
  return { service, documentos, aceptaciones };
}

const VIGENTES = {
  terminos: doc('terminos', '2.0'),
  privacidad: doc('privacidad', '2.0'),
  chat: doc('chat', '1.0'),
};

describe('tipo «chat» en AceptacionesService (HU45)', () => {
  it('el cliente lo acepta y se registra la versión vigente que pone el servidor', async () => {
    const { service, aceptaciones } = servicioCon(VIGENTES);
    await expect(service.aceptar('tok', 'u1', 'cliente', 'chat')).resolves.toEqual(acepto('chat', '1.0'));
    expect(aceptaciones.registrar).toHaveBeenCalledWith('tok', 'u1', 'chat', '1.0');
  });

  it.each(['conductor', 'lavadero', 'admin'] as const)('el rol %s recibe 400 «Ese documento no aplica para tu cuenta»', async (rol) => {
    const { service, aceptaciones } = servicioCon(VIGENTES);
    const intento = service.aceptar('tok', 'u1', rol, 'chat');
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toThrow('Ese documento no aplica para tu cuenta');
    expect(aceptaciones.registrar).not.toHaveBeenCalled();
  });

  it('con una versión vista que ya no es la vigente: 409 VERSION_NO_VIGENTE y no se registra nada', async () => {
    const { service, aceptaciones } = servicioCon(VIGENTES);
    const intento = service.aceptar('tok', 'u1', 'cliente', 'chat', '0.9');
    await expect(intento).rejects.toBeInstanceOf(ConflictException);
    await expect(intento).rejects.toMatchObject({ response: { code: CODIGO_VERSION_NO_VIGENTE } });
    expect(aceptaciones.registrar).not.toHaveBeenCalled();
  });

  it('sin versión publicada: 404 «No hay una versión vigente de ese documento»', async () => {
    const { service } = servicioCon({ terminos: VIGENTES.terminos, privacidad: VIGENTES.privacidad });
    await expect(service.aceptar('tok', 'u1', 'cliente', 'chat')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('NO aparece como política pendiente al iniciar sesión, aunque nunca lo haya aceptado', async () => {
    const { service } = servicioCon(VIGENTES, [acepto('terminos', '2.0'), acepto('privacidad', '2.0')]);
    await expect(service.pendientes('u1', 'cliente')).resolves.toEqual([]);
    await expect(service.tiposPendientes('u1', 'cliente')).resolves.toEqual([]);
  });

  it('aceptoVigente: falso sin aceptación o con una versión anterior; verdadero con la vigente', async () => {
    await expect(servicioCon(VIGENTES).service.aceptoVigente('u1', 'chat')).resolves.toBe(false);
    await expect(servicioCon(VIGENTES, [acepto('chat', '0.9')]).service.aceptoVigente('u1', 'chat')).resolves.toBe(false);
    await expect(servicioCon(VIGENTES, [acepto('chat', '1.0')]).service.aceptoVigente('u1', 'chat')).resolves.toBe(true);
  });

  it('aceptoVigente es falso si no hay versión publicada (nadie la aceptó)', async () => {
    const { service } = servicioCon({ terminos: VIGENTES.terminos });
    await expect(service.aceptoVigente('u1', 'chat')).resolves.toBe(false);
  });

  it('versión nueva: quien aceptó la 1.0 debe aceptar la 1.1, y no se le exige otra cosa', async () => {
    const vigentes = { ...VIGENTES, chat: doc('chat', '1.1') };
    const { service } = servicioCon(vigentes, [acepto('terminos', '2.0'), acepto('privacidad', '2.0'), acepto('chat', '1.0')]);
    await expect(service.aceptoVigente('u1', 'chat')).resolves.toBe(false);
    await expect(service.estado('u1', 'cliente', 'chat')).resolves.toMatchObject({
      aceptada: false,
      versionVigente: '1.1',
      versionAceptada: '1.0',
    });
    await expect(service.pendientes('u1', 'cliente')).resolves.toEqual([]);
  });
});
