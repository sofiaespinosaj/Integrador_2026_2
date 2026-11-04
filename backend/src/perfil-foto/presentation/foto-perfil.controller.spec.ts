import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PayloadTooLargeException, RequestMethod } from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../../auth/presentation/decorators/roles.decorator.js';
import { jpegSoloEstructura } from '../../inspecciones/testing/jpeg-manual.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { BorrarFotoPerfil } from '../application/borrar-foto-perfil.js';
import { CambiarMiFotoUseCase } from '../application/cambiar-mi-foto.use-case.js';
import { ObtenerConductorAsignadoUseCase } from '../application/obtener-conductor-asignado.use-case.js';
import { ObtenerMiFotoUseCase } from '../application/obtener-mi-foto.use-case.js';
import { AlmacenFotosPerfil, ConsultaFotosConductores, LecturaServicioConductor, LimitadorCambios, LimitadorLecturas, PerfilDeUsuario, RepositorioFotosPerfil, ResumenRegulatorioConductor } from '../application/puertos.js';
import { QuitarMiFotoUseCase } from '../application/quitar-mi-foto.use-case.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { REGLAS_FOTO_PERFIL } from '../domain/reglas-foto-perfil.js';
import { LimitadorCambiosEnMemoria } from '../infrastructure/limitador-cambios-en-memoria.js';
import { LimitadorLecturasEnMemoria } from '../infrastructure/limitador-lecturas-en-memoria.js';
import { PerfilFotoModule } from '../perfil-foto.module.js';
import { AlmacenEnMemoria, LecturaEnMemoria, PerfilesEnMemoria, RepositorioEnMemoria, ResumenDePrueba, USUARIO_A } from '../testing/dobles.js';
import { FiltroErroresFotoPerfil } from './filtro-errores-foto-perfil.js';
import { FotoPerfilController } from './foto-perfil.controller.js';

// HU44 · T-07 · RF-01, RF-02, RF-13. Contrato del controlador de la foto de perfil, al estilo del de inspecciones (HU13).
const RAIZ = resolve(__dirname, '..');
const leer = (relativa: string) => readFileSync(join(RAIZ, relativa), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const prototipo = FotoPerfilController.prototype as unknown as Record<string, () => unknown>;
const meta = (clave: string, metodo: string) => Reflect.getMetadata(clave, prototipo[metodo]) as unknown;

const RUTAS = [
  ['obtener', RequestMethod.GET],
  ['cambiar', RequestMethod.PUT],
  ['quitar', RequestMethod.DELETE],
] as const;

describe('contrato del controlador de la foto de perfil', () => {
  it('cuelga de perfil/foto y tiene exactamente las 3 rutas del diseño', () => {
    expect(Reflect.getMetadata(PATH_METADATA, FotoPerfilController)).toBe('perfil/foto');
    expect(Object.getOwnPropertyNames(FotoPerfilController.prototype).filter((m) => m !== 'constructor').sort()).toEqual(
      RUTAS.map((r) => r[0]).sort(),
    );
    for (const [metodo, verbo] of RUTAS) {
      expect(meta(METHOD_METADATA, metodo), metodo).toBe(verbo);
      expect(meta(PATH_METADATA, metodo), metodo).toBe('/');
    }
  });

  it.each(RUTAS.map((r) => r[0]))('%s exige exactamente cliente o conductor (ni admin, ni lavadero)', (metodo) => {
    expect(meta(ROLES_KEY, metodo)).toEqual(['cliente', 'conductor']);
  });

  it('quitar responde 200 (no 204): la app lee el estado «sin foto»', () => {
    expect(meta(HTTP_CODE_METADATA, 'quitar')).toBe(200);
  });

  it('no se salta ningún guard global: sin @PermitePoliticasPendientes ni @Public', () => {
    expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, FotoPerfilController)).toBeUndefined();
    for (const [metodo] of RUTAS) expect(meta(PERMITE_POLITICAS_PENDIENTES_KEY, metodo), metodo).toBeUndefined();
    const codigo = sinComentarios(leer('presentation/foto-perfil.controller.ts'));
    expect(codigo).not.toMatch(/PermitePoliticasPendientes|@Public|SkipThrottle|@Roles\(\)/);
  });

  it('el actor sale del token: ningún @Param, @Body ni @Query con ids de usuario', () => {
    const codigo = sinComentarios(leer('presentation/foto-perfil.controller.ts'));
    expect(codigo).not.toMatch(/@Param\(|@Body\(|@Query\(/);
    expect(codigo).toContain('@CurrentUser()');
  });

  it('la subida acepta un solo archivo `file`, sin otros campos y con el límite de 2 MB', () => {
    const codigo = sinComentarios(leer('presentation/foto-perfil.controller.ts'));
    expect(codigo).toContain("FileInterceptor('file'");
    expect(codigo).toMatch(/files:\s*1,\s*fields:\s*0,\s*parts:\s*2/);
    expect(codigo).toContain('REGLAS_FOTO_PERFIL.maxBytes');
    expect(REGLAS_FOTO_PERFIL.maxBytes).toBe(2 * 1024 * 1024);
  });

  it('usa el filtro propio', () => {
    expect(Reflect.getMetadata('__exceptionFilters__', FotoPerfilController)).toContain(FiltroErroresFotoPerfil);
  });
});

describe('FiltroErroresFotoPerfil', () => {
  function ejecutar(excepcion: ErrorFotoPerfil | PayloadTooLargeException) {
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    new FiltroErroresFotoPerfil().catch(excepcion, { switchToHttp: () => ({ getResponse: () => res }) } as never);
    return res;
  }

  it('responde { statusCode, message, code } con el estado del error', () => {
    const res = ejecutar(new ErrorFotoPerfil('FOTO_GIRADA'));
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 422, message: expect.stringContaining('girada'), code: 'FOTO_GIRADA' });
  });

  it('el 429 lleva Retry-After y la espera en el cuerpo', () => {
    const res = ejecutar(new ErrorFotoPerfil('DEMASIADAS_OPERACIONES', { esperaSegundos: 75 }));
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '75');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 429, esperaSegundos: 75 }));
  });

  it('el 429 de lecturas también lleva Retry-After', () => {
    const res = ejecutar(new ErrorFotoPerfil('DEMASIADAS_CONSULTAS', { esperaSegundos: 12 }));
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '12');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 429, code: 'DEMASIADAS_CONSULTAS', esperaSegundos: 12 }));
  });

  it('el 413 de multer sale como FOTO_MUY_GRANDE en español', () => {
    const res = ejecutar(new PayloadTooLargeException());
    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FOTO_MUY_GRANDE', message: expect.stringContaining('pesada') }));
  });

  it('no pone Retry-After en otros errores', () => {
    expect(ejecutar(new ErrorFotoPerfil('PROHIBIDO')).setHeader).not.toHaveBeenCalled();
  });
});

describe('PerfilFotoModule', () => {
  async function compilar() {
    return Test.createTestingModule({ imports: [PerfilFotoModule] })
      .overrideProvider(AlmacenFotosPerfil)
      .useValue(new AlmacenEnMemoria())
      .overrideProvider(RepositorioFotosPerfil)
      .useValue(new RepositorioEnMemoria())
      .overrideProvider(LecturaServicioConductor)
      .useValue(new LecturaEnMemoria())
      .overrideProvider(ResumenRegulatorioConductor)
      .useValue(new ResumenDePrueba())
      .overrideProvider(ConsultaFotosConductores)
      .useValue({ userTieneFoto: async () => false, conductoresConFoto: async () => new Set<string>() })
      .overrideProvider(PerfilDeUsuario)
      .useValue(new PerfilesEnMemoria([[USUARIO_A, 'cliente']]))
      .compile();
  }

  it('resuelve el controlador, los tres casos de uso y BorrarFotoPerfil (exportado para HU33)', async () => {
    const modulo = await compilar();
    expect(modulo.get(FotoPerfilController)).toBeInstanceOf(FotoPerfilController);
    for (const caso of [ObtenerMiFotoUseCase, CambiarMiFotoUseCase, QuitarMiFotoUseCase, BorrarFotoPerfil, ObtenerConductorAsignadoUseCase]) {
      expect(modulo.get(caso)).toBeInstanceOf(caso);
    }
    expect(Reflect.getMetadata('exports', PerfilFotoModule)).toContain(BorrarFotoPerfil);
    await modulo.close();
  });

  it('el cupo es de 10 por hora y el mismo contador sirve a «cambiar» y «quitar»', async () => {
    const modulo = await compilar();
    expect(modulo.get(LimitadorCambios)).toBeInstanceOf(LimitadorCambiosEnMemoria);
    const quitar = modulo.get(QuitarMiFotoUseCase);
    const actor = { userId: USUARIO_A, rol: 'cliente' };
    for (let i = 0; i < 10; i += 1) await quitar.execute(actor);
    await expect(quitar.execute(actor)).rejects.toMatchObject({ response: { code: 'DEMASIADAS_OPERACIONES' } });
    await expect(modulo.get(CambiarMiFotoUseCase).execute(actor, jpegSoloEstructura(400, 400))).rejects.toMatchObject({
      response: { code: 'DEMASIADAS_OPERACIONES' },
    });
    await modulo.close();
  });

  it('el cupo de lecturas (60 por minuto por usuario) está cableado y las lecturas lo respetan', async () => {
    const modulo = await compilar();
    expect(modulo.get(LimitadorLecturas)).toBeInstanceOf(LimitadorLecturasEnMemoria);
    expect(REGLAS_FOTO_PERFIL.lecturasPorMinuto).toBe(60);
    expect(REGLAS_FOTO_PERFIL.ventanaLecturasMs).toBe(60_000);
    const ver = modulo.get(ObtenerMiFotoUseCase);
    const actor = { userId: USUARIO_A, rol: 'cliente' };
    for (let i = 0; i < 60; i += 1) await ver.execute(actor);
    await expect(ver.execute(actor)).rejects.toMatchObject({ response: { code: 'DEMASIADAS_CONSULTAS' } });
    await modulo.close();
  });

  it('AppModule importa PerfilFotoModule', () => {
    expect(readFileSync(join(RAIZ, '..', 'app.module.ts'), 'utf8')).toMatch(/PerfilFotoModule/);
  });
});
