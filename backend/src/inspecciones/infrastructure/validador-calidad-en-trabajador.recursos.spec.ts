import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LIMITES_ARCHIVO, LIMITES_TRABAJADOR } from '../domain/umbrales-calidad.js';
import { ErrorTrabajadorCalidad, ValidadorCalidadEnTrabajador } from './validador-calidad-en-trabajador.js';

// HU13 · T27b · condición de despliegue 2. Cada trabajador corre con `resourceLimits`: un JPEG patológico que dispare el consumo de
// memoria de un trabajador lo mata a ÉL (error ERR_WORKER_OUT_OF_MEMORY), no al proceso principal. El pool ya retira al trabajador
// caído, rechaza SOLO ese trabajo con ErrorTrabajadorCalidad y el siguiente análisis arranca en un trabajador nuevo.
//
// El «JPEG patológico» se simula con un trabajador de prueba que, si el primer byte del mensaje es 1, llena la memoria del montículo
// de JavaScript sin parar. Por seguridad de la máquina que corre la prueba, si el límite NO se aplicara se detiene solo a los ~700 MB
// y responde «bien»: entonces la prueba falla (el trabajo no se rechazó) sin haber puesto en riesgo nada.
const BACKEND = resolve(__dirname, '..', '..', '..');
const TEMPORAL = join(BACKEND, 'node_modules', '.hu13-recursos-test');
const TRABAJADOR_GLOTON = `
import { parentPort } from 'node:worker_threads';
const respuestaBuena = { guardable: true, limpio: new Uint8Array([1, 2, 3]), aceptable: true, problemas: [], fallaDura: null, metricas: null };
parentPort.on('message', ({ id, jpeg }) => {
  if (jpeg[0] === 1) {
    const trozos = [];
    for (let megas = 0; megas < 700; megas += 1) trozos.push(new Array(131072).fill(1.5)); // ~1 MB de montículo por vuelta
    parentPort.postMessage({ id, resultado: { ...respuestaBuena, limpio: new Uint8Array([9, 9, 9]) } });
    return;
  }
  parentPort.postMessage({ id, resultado: respuestaBuena });
});
`;

describe('límites de recursos de los trabajadores de calidad', () => {
  let rutaGloton: string;

  beforeAll(() => {
    rmSync(TEMPORAL, { recursive: true, force: true });
    mkdirSync(TEMPORAL, { recursive: true });
    rutaGloton = join(TEMPORAL, 'gloton.mjs');
    writeFileSync(rutaGloton, TRABAJADOR_GLOTON);
  });

  afterAll(() => {
    rmSync(TEMPORAL, { recursive: true, force: true });
  });

  describe('LIMITES_TRABAJADOR (valores por defecto)', () => {
    it('el montículo viejo permite el límite de memoria del decodificador (160 MB) más un margen', () => {
      expect(LIMITES_TRABAJADOR.maxOldGenerationSizeMb).toBeGreaterThanOrEqual(LIMITES_ARCHIVO.maxMemoriaMB + 64);
      expect(LIMITES_TRABAJADOR.maxOldGenerationSizeMb).toBe(256);
    });
    it('está congelado y todos sus valores son positivos', () => {
      expect(Object.isFrozen(LIMITES_TRABAJADOR)).toBe(true);
      for (const v of Object.values(LIMITES_TRABAJADOR)) expect(v).toBeGreaterThan(0);
    });
  });

  it('un trabajador que excede su límite de memoria se rechaza SOLO a él con ErrorTrabajadorCalidad…', async () => {
    const pool = new ValidadorCalidadEnTrabajador({
      rutaTrabajador: rutaGloton,
      tamano: 1,
      limitesRecursos: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 8 },
    });
    try {
      await expect(pool.validar(Buffer.from([1, 2, 3]), 'apaisada')).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
    } finally {
      await pool.onModuleDestroy();
    }
  }, 60_000);

  it('…y el SIGUIENTE análisis funciona en un trabajador nuevo (el proceso principal sigue vivo)', async () => {
    const pool = new ValidadorCalidadEnTrabajador({
      rutaTrabajador: rutaGloton,
      tamano: 1,
      limitesRecursos: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 8 },
    });
    try {
      const caido = pool.validar(Buffer.from([1]), 'apaisada').catch((e: unknown) => e);
      const siguiente = pool.validar(Buffer.from([2]), 'apaisada'); // espera en cola detrás del que se cae
      expect(await caido).toBeInstanceOf(ErrorTrabajadorCalidad);
      const r = await siguiente;
      expect(r.guardable).toBe(true);
      expect([...r.limpio!]).toEqual([1, 2, 3]);
      // y otro más, para confirmar que el pool quedó sano
      expect((await pool.validar(Buffer.from([3]), 'apaisada')).guardable).toBe(true);
    } finally {
      await pool.onModuleDestroy();
    }
  }, 60_000);

  it('sin indicar límites se aplican los POR DEFECTO (256 MB de montículo): el glotón también se corta', async () => {
    const pool = new ValidadorCalidadEnTrabajador({ rutaTrabajador: rutaGloton, tamano: 1 });
    try {
      await expect(pool.validar(Buffer.from([1]), 'apaisada')).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
      expect((await pool.validar(Buffer.from([2]), 'apaisada')).guardable).toBe(true);
    } finally {
      await pool.onModuleDestroy();
    }
  }, 120_000);
});
