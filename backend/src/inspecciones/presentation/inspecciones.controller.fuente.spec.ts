import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { ROLES_KEY } from '../../auth/presentation/decorators/roles.decorator.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { TransicionServicioController } from '../../servicios/presentation/transicion-servicio.controller.js';
import { InspeccionesController } from './inspecciones.controller.js';

// HU13 · T29 · RF-07, RF-09, RF-12. Contrato del controlador de la inspección, al estilo de guards-globales.fuente.spec.ts (HU09).
//  · quién entra: escritura solo el conductor; lectura el conductor y el administrador; el cliente NUNCA;
//  · @PermitePoliticasPendientes: en la inspección ya iniciada SÍ (para no dejar el vehículo de un cliente a medias) y en la
//    transición a `inspeccion_inicial` (HU09) NO (el inicio sigue las reglas globales);
//  · ningún decorador que se salte los guards globales, salvo ese;
//  · límites del archivo y campos permitidos.
const RAIZ = resolve(__dirname, '..');
const leer = (relativa: string) => readFileSync(join(RAIZ, relativa), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const prototipo = InspeccionesController.prototype as unknown as Record<string, () => unknown>;
const meta = (clave: string, metodo: string) => Reflect.getMetadata(clave, prototipo[metodo]) as unknown;

const RUTAS = [
  ['abrir', RequestMethod.POST, '/', ['conductor']],
  ['obtener', RequestMethod.GET, '/', ['conductor', 'admin']],
  ['subir', RequestMethod.POST, 'fotos', ['conductor']],
  ['confirmar', RequestMethod.POST, 'fotos/:fotoId/confirmar', ['conductor']],
  ['descartar', RequestMethod.POST, 'fotos/:fotoId/descartar', ['conductor']],
  ['cerrar', RequestMethod.POST, 'cerrar', ['conductor']],
  ['url', RequestMethod.GET, 'fotos/:fotoId/url', ['conductor', 'admin']],
] as const;

describe('contrato del controlador de inspecciones', () => {
  it('cuelga de servicios/:id/inspeccion', () => {
    expect(Reflect.getMetadata(PATH_METADATA, InspeccionesController)).toBe('servicios/:id/inspeccion');
  });

  it('tiene exactamente las 7 rutas del diseño, con su verbo y su ruta', () => {
    const metodos = Object.getOwnPropertyNames(InspeccionesController.prototype).filter((m) => m !== 'constructor');
    expect(metodos.sort()).toEqual(RUTAS.map((r) => r[0]).sort());
    for (const [metodo, verbo, ruta] of RUTAS) {
      expect(meta(METHOD_METADATA, metodo), `${metodo} verbo`).toBe(verbo);
      expect(meta(PATH_METADATA, metodo), `${metodo} ruta`).toBe(ruta);
    }
  });

  it.each(RUTAS.map((r) => [r[0], r[3]] as const))('%s exige los roles %j', (metodo, roles) => {
    expect(meta(ROLES_KEY, metodo)).toEqual(roles);
  });

  it('el cliente no aparece en ninguna ruta, y el administrador solo en las de lectura', () => {
    for (const [metodo, , , roles] of RUTAS) {
      expect(roles as readonly string[]).not.toContain('cliente');
      const lectura = metodo === 'obtener' || metodo === 'url';
      expect((meta(ROLES_KEY, metodo) as string[]).includes('admin')).toBe(lectura);
    }
  });

  it('las rutas de acción responden 200 (no crean un recurso nuevo que se pueda duplicar); subir fija 201 o 200 según el caso', () => {
    for (const metodo of ['abrir', 'confirmar', 'descartar', 'cerrar']) expect(meta(HTTP_CODE_METADATA, metodo)).toBe(200);
    expect(meta(HTTP_CODE_METADATA, 'subir')).toBeUndefined();
    expect(sinComentarios(leer('presentation/inspecciones.controller.ts'))).toMatch(/HttpStatus\.CREATED/);
  });

  describe('@PermitePoliticasPendientes (decisión P7)', () => {
    it('lo lleva el controlador de la inspección, ya iniciada', () => {
      expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, InspeccionesController)).toBe(true);
    });

    it('NO lo lleva la transición a inspeccion_inicial (HU09): el inicio sigue las reglas globales', () => {
      expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, TransicionServicioController)).toBeUndefined();
      const proto = TransicionServicioController.prototype as unknown as Record<string, () => unknown>;
      for (const m of Object.getOwnPropertyNames(proto).filter((x) => x !== 'constructor')) {
        expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, proto[m]), m).toBeUndefined();
      }
      expect(sinComentarios(readFileSync(resolve(RAIZ, '..', 'servicios', 'presentation', 'transicion-servicio.controller.ts'), 'utf8'))).not.toContain(
        'PermitePoliticasPendientes',
      );
    });
  });

  it('ningún decorador salta los guards globales (sesión, estado de la cuenta, rol), salvo PermitePoliticasPendientes', () => {
    const codigo = sinComentarios(leer('presentation/inspecciones.controller.ts'));
    for (const d of ['Public', 'AllowWithoutRole', 'PermiteCuenta', 'ExigeReaceptacionBiometrica']) {
      expect(codigo, d).not.toMatch(new RegExp(`@${d}\\s*\\(`));
    }
  });

  it('la subida limita el archivo: el tope del diseño, 1 archivo, 4 campos y 6 partes', () => {
    const codigo = sinComentarios(leer('presentation/inspecciones.controller.ts'));
    expect(codigo).toMatch(/FileInterceptor\('file',\s*\{\s*limits:\s*\{\s*fileSize:\s*LIMITES_ARCHIVO\.maxBytes,\s*files:\s*1,\s*fields:\s*4,\s*parts:\s*6\s*\}\s*\}\s*\)/);
  });

  it('los identificadores de la URL se validan como UUID (400 si no lo son)', () => {
    const codigo = sinComentarios(leer('presentation/inspecciones.controller.ts'));
    expect(codigo).toContain("new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') })");
    expect((codigo.match(/@Param\('(id|fotoId)', idValido\)/g) ?? []).length).toBe(codigo.match(/@Param\(/g)?.length);
  });

  it('el actor sale del token (@CurrentUser) y ningún DTO admite userId, rol, actor ni fecha', () => {
    const codigo = sinComentarios(leer('presentation/inspecciones.controller.ts'));
    expect(codigo).toContain('@CurrentUser() user: AuthUser');
    for (const dto of ['presentation/dto/subir-toma.dto.ts', 'presentation/dto/confirmar-toma.dto.ts']) {
      const campos = [...sinComentarios(leer(dto)).matchAll(/^\s+(\w+)\?:/gm)].map((m) => m[1]);
      expect(campos.length).toBeGreaterThan(0);
      for (const prohibido of ['userId', 'rol', 'role', 'actor', 'fecha', 'hora', 'confirmadaPor', 'confirmadaAt']) expect(campos).not.toContain(prohibido);
    }
    expect([...sinComentarios(leer('presentation/dto/subir-toma.dto.ts')).matchAll(/^\s+(\w+)\?:/gm)].map((m) => m[1])).toEqual(['angulo', 'claveToma']);
    expect([...sinComentarios(leer('presentation/dto/confirmar-toma.dto.ts')).matchAll(/^\s+(\w+)\?:/gm)].map((m) => m[1])).toEqual(['aceptoAdvertencias']);
  });

  it('el controlador usa el filtro de la inspección y no escribe nada en los logs', () => {
    const codigo = sinComentarios(leer('presentation/inspecciones.controller.ts'));
    expect(codigo).toContain('@UseFilters(FiltroErroresInspeccion)');
    expect(codigo).not.toMatch(/console\.|logger\./i);
  });
});
