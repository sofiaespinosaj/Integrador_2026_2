import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PLANTILLA_ANGULOS } from './domain/plantilla-angulos.js';

// HU13 · Prueba de CONTRATO DE FUENTE (al estilo de las de HU28/HU29): lee el código del módulo y comprueba reglas de diseño.
//  · los umbrales de calidad y los límites viven SOLO en domain/umbrales-calidad.ts (RF-17);
//  · los identificadores de ángulo viven SOLO en domain/plantilla-angulos.ts (RF-01);
//  · el código del módulo no escribe rutas de Storage ni nombres de archivo en los logs (RF-36).
// Se aplica a todo el código de producción del módulo, también al que se escriba en las tareas siguientes.

const RAIZ = join(__dirname);

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}

const rel = (ruta: string) => ruta.slice(RAIZ.length + 1).replaceAll('\\', '/');

const PRODUCCION = archivos(RAIZ)
  .filter((r) => r.endsWith('.ts') && !r.endsWith('.spec.ts'))
  .filter((r) => !rel(r).startsWith('testing/'))
  .map((r) => ({ ruta: rel(r), texto: readFileSync(r, 'utf8') }));

const sinComentarios = (texto: string) => texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('contrato de fuente del módulo de inspecciones (HU13)', () => {
  it('encuentra el código del módulo (la prueba no pasa en vacío)', () => {
    expect(PRODUCCION.map((f) => f.ruta)).toEqual(expect.arrayContaining(['domain/plantilla-angulos.ts', 'domain/umbrales-calidad.ts', 'domain/problemas.ts']));
  });

  it('los números de los umbrales y de los límites solo aparecen en umbrales-calidad.ts', () => {
    // 1024 (tamaño de trabajo), 1280/800 (lado largo), 235 (claros), 5242880 y «5 * 1024 * 1024» (5 MB), 6000 (lado máximo), 160 (MB).
    const prohibido = /(?<![\w.])(1024|1280|800|235|5242880|6000|160)(?![\w.])/;
    for (const f of PRODUCCION.filter((x) => x.ruta !== 'domain/umbrales-calidad.ts')) {
      expect(sinComentarios(f.texto), `${f.ruta} tiene un número de umbral fuera de umbrales-calidad.ts`).not.toMatch(prohibido);
    }
  });

  it('los identificadores de ángulo solo aparecen en plantilla-angulos.ts', () => {
    for (const f of PRODUCCION.filter((x) => x.ruta !== 'domain/plantilla-angulos.ts')) {
      const codigo = sinComentarios(f.texto);
      for (const a of PLANTILLA_ANGULOS) {
        expect(codigo.includes(`'${a.id}'`) || codigo.includes(`"${a.id}"`), `${f.ruta} escribe el ángulo ${a.id}`).toBe(false);
      }
    }
  });

  it('ningún log del módulo menciona rutas de Storage, nombres de archivo ni el archivo', () => {
    const log = /(logger|console)\.\w+\(([^)]*)\)/g;
    for (const f of PRODUCCION) {
      for (const m of sinComentarios(f.texto).matchAll(log)) {
        expect(m[2], `${f.ruta}: ${m[0]}`).not.toMatch(/ruta|path|originalname|filename|nombreArchivo|buffer|\.jpg/i);
      }
    }
  });

  // HU13 · T17/T18 · RNF-02: la única dependencia nueva del backend es jpeg-js, con versión EXACTA, y solo la conoce un archivo.
  describe('dependencia jpeg-js', () => {
    const backend = resolve(__dirname, '..', '..');
    const paquete = JSON.parse(readFileSync(join(backend, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const candado = JSON.parse(readFileSync(join(backend, 'package-lock.json'), 'utf8')) as {
      packages: Record<string, { version?: string; dependencies?: Record<string, string>; license?: string }>;
    };

    it('está declarada con versión exacta 0.4.4, sin ^ ni ~', () => {
      expect(paquete.dependencies['jpeg-js']).toBe('0.4.4');
    });

    it('el lockfile fija la misma versión, con licencia BSD-3-Clause y sin dependencias propias', () => {
      expect(candado.packages['node_modules/jpeg-js'].version).toBe('0.4.4');
      expect(candado.packages['node_modules/jpeg-js'].license).toBe('BSD-3-Clause');
      expect(candado.packages['node_modules/jpeg-js'].dependencies).toBeUndefined();
      expect(candado.packages[''].dependencies?.['jpeg-js']).toBe('0.4.4');
    });

    it('solo infrastructure/validador-calidad-jpegjs.ts lo importa en el código de producción del backend', () => {
      const src = resolve(__dirname, '..');
      const quienes = archivos(src)
        .filter((r) => r.endsWith('.ts') && !r.endsWith('.spec.ts') && !r.replaceAll('\\', '/').includes('/inspecciones/testing/'))
        .filter((r) => /from\s+['"]jpeg-js['"]/.test(readFileSync(r, 'utf8')))
        .map((r) => r.slice(src.length + 1).replaceAll('\\', '/'));
      expect(quienes).toEqual(['inspecciones/infrastructure/validador-calidad-jpegjs.ts']);
    });
  });
});
