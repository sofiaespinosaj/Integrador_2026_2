import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { ROLES_KEY } from '../../auth/presentation/decorators/roles.decorator.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { InspeccionFinalController } from './inspeccion-final.controller.js';

// HU18 · T23 · RH18-06, RH18-80 a 84, RH18-87, CA-7, CA-14. Contrato de FUENTE del controlador de la inspección final, al estilo de
// inspecciones.controller.fuente.spec.ts (HU13): rutas, roles, políticas pendientes, validación de ids y nada en los logs.
//  · escritura solo el conductor; lectura el conductor y el administrador; el CLIENTE nunca (403 en todo, CA-14);
//  · la foto inicial de guía es solo del conductor (el admin lee la inicial por su ruta, D7);
//  · ningún decorador que se salte los guards globales, salvo PermitePoliticasPendientes (la final ya iniciada no se deja a medias).
const RAIZ = resolve(__dirname, '..');
const leer = (relativa: string) => readFileSync(join(RAIZ, relativa), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const prototipo = InspeccionFinalController.prototype as unknown as Record<string, () => unknown>;
const meta = (clave: string, metodo: string) => Reflect.getMetadata(clave, prototipo[metodo]) as unknown;

const RUTAS = [
  ['abrir', RequestMethod.POST, '/', ['conductor']],
  ['obtener', RequestMethod.GET, '/', ['conductor', 'admin']],
  ['subir', RequestMethod.POST, 'fotos', ['conductor']],
  ['confirmar', RequestMethod.POST, 'fotos/:fotoId/confirmar', ['conductor']],
  ['descartar', RequestMethod.POST, 'fotos/:fotoId/descartar', ['conductor']],
  ['url', RequestMethod.GET, 'fotos/:fotoId/url', ['conductor', 'admin']],
  ['fotoInicial', RequestMethod.GET, 'angulos/:angulo/foto-inicial', ['conductor']],
  ['registrarExcepcion', RequestMethod.POST, 'excepciones', ['conductor']],
  ['retirarExcepcion', RequestMethod.POST, 'excepciones/:excepcionId/retirar', ['conductor']],
  ['cerrar', RequestMethod.POST, 'cerrar', ['conductor']],
] as const;
const LECTURA_ADMIN = ['obtener', 'url'];

describe('contrato del controlador de la inspección final', () => {
  it('cuelga de servicios/:id/inspeccion-final, separado de la inicial', () => {
    expect(Reflect.getMetadata(PATH_METADATA, InspeccionFinalController)).toBe('servicios/:id/inspeccion-final');
  });

  it('tiene exactamente las 10 rutas del diseño, con su verbo y su ruta', () => {
    const metodos = Object.getOwnPropertyNames(InspeccionFinalController.prototype).filter((m) => m !== 'constructor');
    expect(metodos.sort()).toEqual(RUTAS.map((r) => r[0]).sort());
    for (const [metodo, verbo, ruta] of RUTAS) {
      expect(meta(METHOD_METADATA, metodo), `${metodo} verbo`).toBe(verbo);
      expect(meta(PATH_METADATA, metodo), `${metodo} ruta`).toBe(ruta);
    }
  });

  it.each(RUTAS.map((r) => [r[0], r[3]] as const))('%s exige los roles %j', (metodo, roles) => {
    expect(meta(ROLES_KEY, metodo)).toEqual(roles);
  });

  it('el cliente no aparece en ninguna ruta; el administrador solo en las de lectura de la final (no en la foto inicial)', () => {
    for (const [metodo, , , roles] of RUTAS) {
      expect(roles as readonly string[]).not.toContain('cliente');
      expect((meta(ROLES_KEY, metodo) as string[]).includes('admin'), metodo).toBe(LECTURA_ADMIN.includes(metodo));
    }
  });

  it('las acciones responden 200; subir y registrar fijan 201 o 200 según sea nuevo', () => {
    for (const metodo of ['abrir', 'confirmar', 'descartar', 'retirarExcepcion', 'cerrar']) expect(meta(HTTP_CODE_METADATA, metodo), metodo).toBe(200);
    for (const metodo of ['subir', 'registrarExcepcion']) expect(meta(HTTP_CODE_METADATA, metodo), metodo).toBeUndefined();
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    expect((codigo.match(/HttpStatus\.CREATED/g) ?? []).length).toBe(2);
  });

  it('lleva @PermitePoliticasPendientes: la inspección final ya iniciada no se deja a medias', () => {
    expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, InspeccionFinalController)).toBe(true);
  });

  it('ningún decorador salta los guards globales (sesión, estado de la cuenta, rol), ni lleva Throttle con nombre', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    for (const d of ['Public', 'AllowWithoutRole', 'PermiteCuenta', 'ExigeReaceptacionBiometrica', 'SkipThrottle', 'Throttle', 'UseGuards']) {
      expect(codigo, d).not.toMatch(new RegExp(`@${d}\\s*\\(`));
    }
  });

  it('la subida limita el archivo igual que la inicial: el tope del diseño, 1 archivo, 4 campos y 6 partes', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    expect(codigo).toMatch(/FileInterceptor\('file',\s*\{\s*limits:\s*\{\s*fileSize:\s*LIMITES_ARCHIVO\.maxBytes,\s*files:\s*1,\s*fields:\s*4,\s*parts:\s*6\s*\}\s*\}\s*\)/);
  });

  it('los identificadores de la URL se validan como UUID (400 si no lo son); el ángulo lo valida el caso de uso', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    expect(codigo).toContain("new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') })");
    const parametros = codigo.match(/@Param\([^)]*\)/g) ?? [];
    expect(parametros.length).toBeGreaterThan(0);
    for (const p of parametros) {
      if (p.includes("'angulo'")) expect(p).toBe("@Param('angulo')");
      else expect(p, p).toMatch(/@Param\('(id|fotoId|excepcionId)', idValido\)/);
    }
  });

  it('el actor sale del token y ningún DTO admite userId, rol, actor, fecha ni texto libre', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    expect(codigo).toContain('@CurrentUser() user: AuthUser');
    const dto = sinComentarios(leer('presentation/dto/registrar-excepcion.dto.ts'));
    const campos = [...dto.matchAll(/^\s+(\w+)\?:/gm)].map((m) => m[1]);
    expect(campos).toEqual(['angulo', 'motivo']);
    for (const prohibido of ['userId', 'rol', 'role', 'actor', 'fecha', 'hora', 'comentario', 'texto', 'descripcion', 'nota']) expect(campos).not.toContain(prohibido);
  });

  it('el controlador usa el filtro de la inspección y no escribe nada en los logs (ni rutas, ni URLs)', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    expect(codigo).toContain('@UseFilters(FiltroErroresInspeccion)');
    expect(codigo).not.toMatch(/console\.|logger\./i);
  });

  it('no importa nada del módulo de servicios ni de IA', () => {
    const codigo = sinComentarios(leer('presentation/inspeccion-final.controller.ts'));
    const importaciones = codigo.match(/from '[^']+'/g) ?? [];
    expect(importaciones.length).toBeGreaterThan(0);
    for (const i of importaciones) expect(i, i).not.toMatch(/servicios|reportes-inicial|detector|vision/i);
  });
});
