import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../auth/presentation/decorators/roles.decorator.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { ReportesInicialController } from './reportes-inicial.controller.js';
import { ReportesPendientesController } from './reportes-pendientes.controller.js';

// HU15 · T16a · RH15-49…52, RH15-59…62, RNF-04. Contrato de los controladores del reporte, al estilo de inspecciones.controller.fuente.spec.ts (HU13):
//  · QUIÉN entra: las rutas admiten conductor, cliente y administrador y es el CASO DE USO quien aplica la tabla de acceso (ajeno → 404 primero,
//    rol equivocado → 403, estado equivocado → 409). Si la ruta filtrara por rol, un cliente ajeno recibiría 403 en vez de 404 y se sabría que existe;
//  · @PermitePoliticasPendientes: una vez iniciado el reporte nadie queda a medias (EstadoCuentaGuard y los demás guards globales siguen aplicando);
//  · ningún decorador que se salte un guard, ni @Throttle con nombre (no se toca ThrottlerModule ni el SkipThrottle de DELETE /cuenta);
//  · todo pasa por el límite por usuario y por validación de UUID; nada se registra en consola.
const RAIZ = resolve(__dirname, '..');
const leer = (relativa: string) => readFileSync(join(RAIZ, relativa), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const TODOS = ['conductor', 'cliente', 'admin'];

const meta = (clase: { prototype: object }, clave: string, metodo: string) => Reflect.getMetadata(clave, (clase.prototype as Record<string, () => unknown>)[metodo]!) as unknown;

const RUTAS_REPORTE = [
  ['crear', RequestMethod.POST, '/'],
  ['obtener', RequestMethod.GET, '/'],
  ['agregarHallazgo', RequestMethod.POST, 'hallazgos'],
  ['auditarHallazgo', RequestMethod.PATCH, 'hallazgos/:hallazgoId'],
  ['enviar', RequestMethod.POST, 'enviar'],
  ['ajustar', RequestMethod.POST, 'ajustar'],
  ['responder', RequestMethod.POST, 'responder'],
  ['visto', RequestMethod.POST, 'visto'],
  ['url', RequestMethod.GET, 'fotos/:fotoId/url'],
] as const;
const RUTAS_LISTAS = [
  ['pendientes', RequestMethod.GET, 'pendientes'],
  ['avisos', RequestMethod.GET, 'avisos'],
  ['notificaciones', RequestMethod.GET, 'notificaciones'],
  ['leida', RequestMethod.POST, 'notificaciones/:id/leida'],
] as const;

describe('rutas', () => {
  it('el reporte cuelga de servicios/:id/reporte-inicial y las listas de reportes-inicial', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ReportesInicialController)).toBe('servicios/:id/reporte-inicial');
    expect(Reflect.getMetadata(PATH_METADATA, ReportesPendientesController)).toBe('reportes-inicial');
  });

  it('el controlador del reporte tiene exactamente las 9 rutas del diseño, con su verbo y su ruta', () => {
    const metodos = Object.getOwnPropertyNames(ReportesInicialController.prototype).filter((m) => m !== 'constructor');
    expect(metodos.sort()).toEqual(RUTAS_REPORTE.map((r) => r[0]).sort());
    for (const [metodo, verbo, ruta] of RUTAS_REPORTE) {
      expect(meta(ReportesInicialController, METHOD_METADATA, metodo), `${metodo} verbo`).toBe(verbo);
      expect(meta(ReportesInicialController, PATH_METADATA, metodo), `${metodo} ruta`).toBe(ruta);
    }
  });

  it('el de las listas tiene exactamente «pendientes», «avisos» y la bandeja de notificaciones (D13)', () => {
    const metodos = Object.getOwnPropertyNames(ReportesPendientesController.prototype).filter((m) => m !== 'constructor');
    expect(metodos.sort()).toEqual(RUTAS_LISTAS.map((r) => r[0]).sort());
    for (const [metodo, verbo, ruta] of RUTAS_LISTAS) {
      expect(meta(ReportesPendientesController, METHOD_METADATA, metodo), metodo).toBe(verbo);
      expect(meta(ReportesPendientesController, PATH_METADATA, metodo), metodo).toBe(ruta);
    }
  });

  it('las acciones que no crean un recurso nuevo responden 200 (repetirlas es idempotente); agregar a mano crea y crear/ajustar fijan 201 o 200 según el caso', () => {
    for (const metodo of ['auditarHallazgo', 'enviar', 'responder', 'visto']) expect(meta(ReportesInicialController, HTTP_CODE_METADATA, metodo), metodo).toBe(200);
    for (const metodo of ['agregarHallazgo', 'crear', 'ajustar', 'obtener', 'url']) expect(meta(ReportesInicialController, HTTP_CODE_METADATA, metodo), metodo).toBeUndefined();
    expect(sinComentarios(leer('presentation/reportes-inicial.controller.ts'))).toMatch(/HttpStatus\.CREATED/);
  });
});

describe('quién entra y qué guards rigen', () => {
  it.each(RUTAS_REPORTE.map((r) => [r[0]] as const))('%s admite conductor, cliente y administrador (el caso de uso aplica la tabla de acceso)', (metodo) => {
    expect(meta(ReportesInicialController, ROLES_KEY, metodo)).toEqual(TODOS);
  });

  it.each(RUTAS_LISTAS.map((r) => [r[0]] as const))('%s admite los tres roles y es el caso de uso quien responde 403 al que no corresponde', (metodo) => {
    expect(meta(ReportesPendientesController, ROLES_KEY, metodo)).toEqual(TODOS);
  });

  it('ambos controladores llevan @PermitePoliticasPendientes (nadie queda a medias con el vehículo del cliente)', () => {
    expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, ReportesInicialController)).toBe(true);
    expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, ReportesPendientesController)).toBe(true);
  });

  it.each(['presentation/reportes-inicial.controller.ts', 'presentation/reportes-pendientes.controller.ts'])('%s no se salta ningún guard global ni toca los límites con nombre', (archivo) => {
    const codigo = sinComentarios(leer(archivo));
    for (const prohibido of ['@Public', 'AllowWithoutRole', 'PermiteCuenta', 'SkipThrottle', '@Throttle', 'UseGuards']) expect(codigo, prohibido).not.toContain(prohibido);
  });

  it('ninguna ruta devuelve el usuario ni el rol: el rol del token solo se usa para armar el actor', () => {
    for (const archivo of ['presentation/reportes-inicial.controller.ts', 'presentation/reportes-pendientes.controller.ts']) {
      expect(sinComentarios(leer(archivo)), archivo).not.toMatch(/user\.email|\.role\b(?!\s*\?\?)/);
    }
  });
});

describe('límite, validación y registros', () => {
  it('cada manejador pasa por el límite por usuario ANTES de ejecutar el caso de uso', () => {
    for (const archivo of ['presentation/reportes-inicial.controller.ts', 'presentation/reportes-pendientes.controller.ts']) {
      const codigo = sinComentarios(leer(archivo));
      const manejadores = codigo.match(/\n  (?:async )?\w+\(\s*@CurrentUser\(\)[\s\S]*?\n  \}/g) ?? [];
      expect(manejadores.length, archivo).toBeGreaterThan(0);
      for (const manejador of manejadores) {
        expect(manejador, manejador.slice(0, 60)).toContain('this.limitador.exigir(');
        expect(manejador.indexOf('this.limitador.exigir('), manejador.slice(0, 60)).toBeLessThan(manejador.indexOf('.execute('));
      }
    }
  });

  it('los identificadores de la URL se validan como UUID; un valor raro es un 400 en español', () => {
    const codigo = sinComentarios(leer('presentation/reportes-inicial.controller.ts'));
    expect(codigo).toContain('ParseUUIDPipe');
    expect(codigo).toContain("Identificador no válido");
    expect((codigo.match(/@Param\('(?:id|hallazgoId|fotoId)', idValido\)/g) ?? []).length).toBeGreaterThanOrEqual(8);
    expect(codigo).not.toMatch(/@Param\('(?:id|hallazgoId|fotoId)'\)/);
  });

  it('usa su propio filtro de errores (conserva «pendientes» y «esperaSegundos»)', () => {
    expect(sinComentarios(leer('presentation/reportes-inicial.controller.ts'))).toContain('@UseFilters(FiltroErroresReporte)');
    expect(sinComentarios(leer('presentation/reportes-pendientes.controller.ts'))).toContain('@UseFilters(FiltroErroresReporte)');
  });

  it('no escribe nada en la consola ni en registros (en un reporte hay fotos, placas y comentarios de personas)', () => {
    for (const archivo of ['presentation/reportes-inicial.controller.ts', 'presentation/reportes-pendientes.controller.ts', 'presentation/filtro-errores-reporte.ts', 'infrastructure/limitador-reportes.ts']) {
      expect(sinComentarios(leer(archivo)), archivo).not.toMatch(/console\.|Logger|logger\./);
    }
  });
});

describe('cuerpos de entrada (DTO)', () => {
  const DTOS = ['agregar-hallazgo.dto.ts', 'auditar-hallazgo.dto.ts', 'responder-reporte.dto.ts'];

  it.each(DTOS)('%s deja pasar solo sus propiedades (@Allow) y el pipe global rechaza cualquier otra, como `role` o `autorId`', (archivo) => {
    const codigo = sinComentarios(leer(`presentation/dto/${archivo}`));
    expect((codigo.match(/@Allow\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(codigo).not.toMatch(/\b(rol|role|autorId|userId|usuario|hora|fecha)\b/i);
  });

  it('los campos son exactamente los del contrato', () => {
    const campos = (archivo: string) => [...sinComentarios(leer(`presentation/dto/${archivo}`)).matchAll(/^\s+(\w+)\??:\s*unknown;/gm)].map((m) => m[1]);
    expect(campos('agregar-hallazgo.dto.ts')).toEqual(['fotoId', 'tipo', 'zona', 'comentario']);
    expect(campos('auditar-hallazgo.dto.ts')).toEqual(['estado', 'comentario']);
    expect(campos('responder-reporte.dto.ts')).toEqual(['aceptar', 'comentario', 'marcas', 'agregados']);
  });
});
