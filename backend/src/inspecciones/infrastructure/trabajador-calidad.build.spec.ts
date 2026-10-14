import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import * as jpeg from 'jpeg-js';
import { texturaNitida } from '../testing/imagenes-sinteticas.js';

// HU13 · T27a · condición de despliegue 1. El trabajador de calidad (worker_threads) tiene que terminar en `dist/` JUNTO al módulo que
// lo abre y resolverse desde su ruta COMPILADA, sin depender de ts-node ni de que el código corra como TypeScript. Esta prueba compila
// con la configuración REAL del proyecto (tsconfig.build.json, la que usa `nest build`) a una carpeta temporal —no se ejecuta
// `npm run build` ni se toca ./backend/dist— y abre el pool desde allí SIN indicar ninguna ruta de trabajador.
const BACKEND = resolve(__dirname, '..', '..', '..');
const SRC = join(BACKEND, 'src');
const TEMPORAL = join(BACKEND, 'node_modules', '.hu13-build-test');
const normaliza = (ruta: string) => ruta.replaceAll('\\', '/');
const TRABAJADOR_TS = join(__dirname, 'trabajador-calidad.worker.ts');
const POOL_TS = join(__dirname, 'validador-calidad-en-trabajador.ts');

describe('el trabajador de calidad en el build real (tsconfig.build.json, nest build)', () => {
  let opciones: ts.CompilerOptions;
  let archivosDelBuild: string[];

  beforeAll(() => {
    const leido = ts.readConfigFile(join(BACKEND, 'tsconfig.build.json'), ts.sys.readFile);
    expect(leido.error).toBeUndefined();
    const parseado = ts.parseJsonConfigFileContent(leido.config, ts.sys, BACKEND);
    opciones = parseado.options;
    archivosDelBuild = parseado.fileNames.map(normaliza);
  });

  it('la configuración del build INCLUYE el trabajador y el pool (no los excluye ni los deja fuera)', () => {
    expect(archivosDelBuild).toContain(normaliza(TRABAJADOR_TS));
    expect(archivosDelBuild).toContain(normaliza(POOL_TS));
  });

  it('el build usa tsc (nest build), sin webpack —que empaquetaría el trabajador y rompería su ruta—, y se arranca con node dist', () => {
    const nest = JSON.parse(readFileSync(join(BACKEND, 'nest-cli.json'), 'utf8')) as { compilerOptions?: Record<string, unknown> };
    const paquete = JSON.parse(readFileSync(join(BACKEND, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(nest.compilerOptions?.webpack).toBeUndefined();
    expect(nest.compilerOptions?.builder).toBeUndefined();
    expect(nest.compilerOptions?.tsConfigPath).toBeUndefined(); // usa tsconfig.build.json por defecto
    expect(paquete.scripts.build).toBe('nest build');
    expect(paquete.scripts['start:prod']).toBe('node dist/main');
  });

  describe('compilado a una carpeta temporal', () => {
    let rutaPool: string;
    let rutaTrabajador: string;

    beforeAll(() => {
      rmSync(TEMPORAL, { recursive: true, force: true });
      const programa = ts.createProgram({
        rootNames: [POOL_TS, TRABAJADOR_TS],
        options: { ...opciones, outDir: TEMPORAL, incremental: false, tsBuildInfoFile: undefined, noEmit: false, declaration: false, sourceMap: false },
      });
      const errores = ts.getPreEmitDiagnostics(programa).filter((d) => d.category === ts.DiagnosticCategory.Error);
      expect(errores.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '))).toEqual([]);
      const emision = programa.emit();
      expect(emision.emitSkipped).toBe(false);
      writeFileSync(join(TEMPORAL, 'package.json'), JSON.stringify({ type: 'module' }));
      rutaPool = join(TEMPORAL, 'inspecciones', 'infrastructure', 'validador-calidad-en-trabajador.js');
      rutaTrabajador = join(TEMPORAL, 'inspecciones', 'infrastructure', 'trabajador-calidad.worker.js');
    }, 180_000);

    afterAll(() => {
      rmSync(TEMPORAL, { recursive: true, force: true });
    });

    it('el trabajador se emite JUNTO al módulo que lo abre (misma carpeta, como quedará en dist/)', () => {
      expect(existsSync(rutaTrabajador)).toBe(true);
      expect(existsSync(rutaPool)).toBe(true);
      expect(normaliza(rutaTrabajador).replace(/[^/]+$/, '')).toBe(normaliza(rutaPool).replace(/[^/]+$/, ''));
    });

    it('lo que se emite es JavaScript plano que no depende de ts-node ni de rutas .ts', () => {
      const pool = readFileSync(rutaPool, 'utf8');
      const trabajador = readFileSync(rutaTrabajador, 'utf8');
      expect(pool).toContain('./trabajador-calidad.worker.js');
      for (const codigo of [pool, trabajador]) {
        expect(codigo).not.toMatch(/ts-node|tsx|\.ts['"`)]/);
      }
      expect(trabajador).toContain('worker_threads');
    });

    it('la ruta por defecto del pool se resuelve desde el archivo COMPILADO: abre el trabajador real y analiza una foto', async () => {
      const modulo = (await import(pathToFileURL(rutaPool).href)) as typeof import('./validador-calidad-en-trabajador.js');
      const pool = new modulo.ValidadorCalidadEnTrabajador({ tamano: 1 }); // SIN rutaTrabajador: usa la de por defecto
      try {
        const imagen = texturaNitida(1280, 720, 11);
        const archivo = jpeg.encode({ data: imagen.datos, width: imagen.ancho, height: imagen.alto }, 80).data;
        const r = await pool.validar(archivo, 'apaisada');
        expect(r.guardable).toBe(true);
        expect(r.aceptable).toBe(true);
        expect(r.metricas?.ladoLargo).toBe(1280);
      } finally {
        await pool.onModuleDestroy();
      }
    }, 120_000);

    it('lo emitido no vive en src/: el pool compilado no se resuelve contra los .ts del repositorio', () => {
      expect(normaliza(rutaPool)).not.toContain(normaliza(SRC));
      expect(normaliza(rutaTrabajador)).not.toContain(normaliza(SRC));
    });
  });
});
