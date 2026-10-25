import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// HU19 · RNF-05, CA 22 · reglas de LECTURA DE CÓDIGO. Fallan si alguien las rompe.
//  · El módulo NUEVO no depende de casos de uso ni de controladores de `inspecciones/` (solo de su dominio y de sus piezas puras de infraestructura).
//  · Ningún archivo de `inspecciones/` importa el módulo nuevo: la IA de HU19 vive aparte, así que CA-5 de HU18 (sin IA en la inspección final) se cumple.
//  · «fotos finales» es el nombre de la inspección final de HU18 y no se usa en el módulo (CA-25): aquí se dice «reporte comparativo».
//  · Los registros (logger/console) solo llevan códigos: nunca rutas, URL, nombres de archivo ni imágenes.
const RAIZ_MODULO = import.meta.dirname;
const RAIZ_INSPECCIONES = join(RAIZ_MODULO, '..', 'inspecciones');
const ESTE_ARCHIVO = 'reportes-comparativo.reglas-de-codigo.spec.ts';

const normalizar = (texto: string) => texto.replace(/\r\n/g, '\n');
const sinComentarios = (codigo: string) =>
  normalizar(codigo)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((linea) => linea.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n');

function archivosTs(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return archivosTs(ruta);
    return ruta.endsWith('.ts') ? [ruta] : [];
  });
}

// --- Las reglas, como funciones puras (se prueban a sí mismas abajo) ------------------------------------------------------
export function importaCasosDeUsoDeInspecciones(codigo: string): boolean {
  // El puerto del almacén de fotos (almacen-fotos) es la única pieza de application que se comparte, como hace HU15: no es un caso de uso.
  return /from\s+['"][^'"]*inspecciones\/(application|presentation)\/(?!almacen-fotos)/.test(sinComentarios(codigo));
}

export function importaElModuloNuevo(codigo: string): boolean {
  return /from\s+['"][^'"]*reportes-comparativo/.test(sinComentarios(codigo));
}

export function usaTerminologiaDeLaFinal(codigo: string): boolean {
  return /fotos?\s+finales|fotograf[ií]as\s+finales/i.test(normalizar(codigo));
}

export function registrosConDatosSensibles(codigo: string): string[] {
  return sinComentarios(codigo)
    .split('\n')
    .filter((linea) => {
      if (!/\b(logger|console)\s*\.\s*(log|warn|error|debug|info)\s*\(/.test(linea)) return false;
      const sensible = '(ruta|path|filename|buffer|jpeg|url|llave|key)';
      // Una interpolación con un valor sensible, un identificador sensible como argumento, o un archivo / dirección escritos en el texto.
      return new RegExp(`\\$\\{[^}]*\\b${sensible}\\b[^}]*\\}`, 'i').test(linea) || new RegExp(`\\(\\s*${sensible}\\b`, 'i').test(linea) || /\.jpe?g|https?:/i.test(linea);
    });
}

describe('el detector de reglas funciona (si no detectara, las pruebas de abajo no valdrían)', () => {
  it('detecta importar casos de uso o controladores de inspecciones', () => {
    expect(importaCasosDeUsoDeInspecciones("import { X } from '../../inspecciones/application/cerrar-inspeccion-final.use-case.js';")).toBe(true);
    expect(importaCasosDeUsoDeInspecciones("import { X } from '../../inspecciones/presentation/inspeccion-final.controller.js';")).toBe(true);
    expect(importaCasosDeUsoDeInspecciones("import { X } from '../../inspecciones/domain/plantilla-angulos.js';")).toBe(false);
    expect(importaCasosDeUsoDeInspecciones("// import { X } from '../../inspecciones/application/x.js';")).toBe(false);
    expect(importaCasosDeUsoDeInspecciones("import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';")).toBe(false);
  });

  it('detecta que un archivo importe el módulo nuevo', () => {
    expect(importaElModuloNuevo("import { X } from '../reportes-comparativo/domain/estados.js';")).toBe(true);
    expect(importaElModuloNuevo("import { X } from '../reportes-inicial/domain/estados.js';")).toBe(false);
  });

  it('detecta la terminología de la inspección final', () => {
    expect(usaTerminologiaDeLaFinal('las fotos finales del vehículo')).toBe(true);
    expect(usaTerminologiaDeLaFinal('Fotografías  finales')).toBe(true);
    expect(usaTerminologiaDeLaFinal('el reporte comparativo y la inspección final')).toBe(false);
  });

  it('detecta registros con rutas, URL, archivos o imágenes', () => {
    expect(registrosConDatosSensibles("this.logger.warn(`falló ${ruta}`);")).toHaveLength(1);
    expect(registrosConDatosSensibles("console.log('foto.jpg')")).toHaveLength(1);
    expect(registrosConDatosSensibles("logger.error(`url=${url}`)")).toHaveLength(1);
    expect(registrosConDatosSensibles("this.logger.warn('COMPARADOR_NO_DISPONIBLE http=503');")).toHaveLength(0);
    expect(registrosConDatosSensibles("// logger.warn(ruta)")).toHaveLength(0);
  });
});

describe('el módulo reportes-comparativo respeta las reglas de HU18', () => {
  const propios = archivosTs(RAIZ_MODULO).filter((r) => !r.endsWith(ESTE_ARCHIVO));
  const produccion = propios.filter((r) => !r.endsWith('.spec.ts'));

  it('hay archivos que revisar', () => {
    expect(produccion.length).toBeGreaterThan(5);
  });

  it('no importa casos de uso ni controladores de la inspección (solo su dominio y piezas puras)', () => {
    const violan = propios.filter((r) => importaCasosDeUsoDeInspecciones(readFileSync(r, 'utf8'))).map((r) => relative(RAIZ_MODULO, r));
    expect(violan).toEqual([]);
  });

  it('no usa «fotos finales» ni «fotografías finales» (CA-25)', () => {
    const violan = propios.filter((r) => usaTerminologiaDeLaFinal(readFileSync(r, 'utf8'))).map((r) => relative(RAIZ_MODULO, r));
    expect(violan).toEqual([]);
  });

  it('sus registros solo llevan códigos (nunca rutas, URL, archivos ni imágenes)', () => {
    const violan = produccion.flatMap((r) => registrosConDatosSensibles(readFileSync(r, 'utf8')).map((l) => `${relative(RAIZ_MODULO, r)}: ${l.trim()}`));
    expect(violan).toEqual([]);
  });
});

describe('ningún archivo de la inspección importa el módulo nuevo (CA-5: sin IA en la inspección final)', () => {
  it('ni de producción ni de prueba', () => {
    const archivos = archivosTs(RAIZ_INSPECCIONES);
    expect(archivos.length).toBeGreaterThan(50);
    const violan = archivos.filter((r) => importaElModuloNuevo(readFileSync(r, 'utf8'))).map((r) => relative(RAIZ_INSPECCIONES, r).split(sep).join('/'));
    expect(violan).toEqual([]);
  });
});
