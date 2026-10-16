import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';
import * as jpeg from 'jpeg-js';
import { ValidadorCalidadImagen, type ResultadoValidacion } from '../application/validador-calidad-imagen.js';
import { borrosa, texturaNitida, type ImagenRGBA } from '../testing/imagenes-sinteticas.js';
import { ValidadorCalidadJpegJs } from './validador-calidad-jpegjs.js';
import { ErrorTrabajadorCalidad, ValidadorCalidadEnTrabajador, type TrabajadorLike } from './validador-calidad-en-trabajador.js';

// HU13 · T20 · RF-20. El análisis (decodificar con jpeg-js) bloquea el hilo principal entre 115 y 238 ms (T19), así que corre en
// `worker_threads`. Aquí se prueba (1) la lógica del pool con trabajadores FALSOS (tamaño, cola, caídas, tiempo máximo, cierre) y
// (2) el comportamiento con el trabajador REAL, compilado a una carpeta temporal (vitest corre TypeScript, un Worker necesita JS).
const RESULTADO: ResultadoValidacion = {
  guardable: true,
  limpio: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  aceptable: true,
  problemas: [],
  fallaDura: null,
  metricas: null,
};

class TrabajadorFalso extends EventEmitter implements TrabajadorLike {
  enviados: Array<{ id: number; jpeg: Uint8Array; orientacion: string }> = [];
  terminado = false;
  postMessage(mensaje: unknown): void {
    this.enviados.push(mensaje as never);
  }
  terminate(): Promise<number> {
    this.terminado = true;
    return Promise.resolve(0);
  }
  unref(): this {
    return this;
  }
  // El trabajador «responde» al trabajo `id`: el limpio vuelve como Uint8Array, como en un mensaje real.
  responder(id: number, resultado: unknown = { ...RESULTADO, limpio: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }): void {
    this.emit('message', { id, resultado });
  }
  fallar(id: number, error = 'fallo del análisis'): void {
    this.emit('message', { id, error });
  }
}

function fabrica() {
  const creados: TrabajadorFalso[] = [];
  return {
    creados,
    crearTrabajador: () => {
      const t = new TrabajadorFalso();
      creados.push(t);
      return t;
    },
  };
}

const JPEG_DE_PRUEBA = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('ValidadorCalidadEnTrabajador · lógica del pool (trabajadores falsos)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('cumple el puerto ValidadorCalidadImagen', () => {
    expect(new ValidadorCalidadEnTrabajador({ ...fabrica() })).toBeInstanceOf(ValidadorCalidadImagen);
  });

  it('manda el trabajo a un trabajador y resuelve con su resultado (el limpio vuelve como Buffer)', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador(f);
    const promesa = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    expect(f.creados).toHaveLength(1);
    expect(f.creados[0].enviados).toHaveLength(1);
    expect(f.creados[0].enviados[0].orientacion).toBe('apaisada');
    f.creados[0].responder(f.creados[0].enviados[0].id);
    const r = await promesa;
    expect(r.guardable).toBe(true);
    expect(Buffer.isBuffer(r.limpio)).toBe(true);
    expect([...r.limpio!]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });

  it('un resultado sin limpio (falla dura) vuelve con limpio null', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador(f);
    const promesa = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    f.creados[0].responder(f.creados[0].enviados[0].id, { ...RESULTADO, guardable: false, limpio: null });
    expect((await promesa).limpio).toBeNull();
  });

  it('le envía una COPIA: el búfer del llamador no se desprende ni se altera', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador(f);
    const entrada = JPEG_DE_PRUEBA();
    const antes = Buffer.from(entrada);
    const promesa = pool.validar(entrada, 'apaisada');
    const enviado = f.creados[0].enviados[0].jpeg;
    expect(enviado.buffer).not.toBe(entrada.buffer);
    expect(entrada.byteLength).toBe(antes.byteLength);
    expect(entrada.equals(antes)).toBe(true);
    f.creados[0].responder(f.creados[0].enviados[0].id);
    await promesa;
  });

  it('respeta el tamaño del pool (2): con 5 trabajos solo hay 2 en vuelo y los demás esperan en cola, en orden', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 2 });
    const orden: number[] = [];
    const promesas = [0, 1, 2, 3, 4].map((n) => pool.validar(Buffer.from([0xff, 0xd8, 0xff, n]), 'apaisada').then(() => orden.push(n)));
    expect(f.creados).toHaveLength(2);
    expect(f.creados.flatMap((t) => t.enviados)).toHaveLength(2);

    const [a, b] = f.creados;
    a.responder(a.enviados[0].id);
    await Promise.resolve();
    await Promise.resolve();
    expect(f.creados).toHaveLength(2); // reutiliza el trabajador libre, no crea otro
    expect(a.enviados).toHaveLength(2); // el trabajo 2 pasó al trabajador que quedó libre
    expect(a.enviados[1].jpeg[3]).toBe(2);

    b.responder(b.enviados[0].id);
    await Promise.resolve();
    await Promise.resolve();
    expect(b.enviados[1].jpeg[3]).toBe(3);

    a.responder(a.enviados[1].id);
    await Promise.resolve();
    await Promise.resolve();
    expect(a.enviados[2].jpeg[3]).toBe(4);
    b.responder(b.enviados[1].id);
    a.responder(a.enviados[2].id);
    await Promise.all(promesas);
    expect(orden).toEqual([0, 1, 2, 3, 4]);
    expect(f.creados).toHaveLength(2);
  });

  it('empareja las respuestas por id aunque lleguen en otro orden', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 2 });
    const p1 = pool.validar(Buffer.from([0xff, 0xd8, 0xff, 1]), 'apaisada');
    const p2 = pool.validar(Buffer.from([0xff, 0xd8, 0xff, 2]), 'apaisada');
    const [a, b] = f.creados;
    b.responder(b.enviados[0].id, { ...RESULTADO, aceptable: false });
    a.responder(a.enviados[0].id, { ...RESULTADO, aceptable: true });
    expect((await p1).aceptable).toBe(true);
    expect((await p2).aceptable).toBe(false);
  });

  it('si el trabajador devuelve un error, rechaza ese trabajo con ErrorTrabajadorCalidad y el trabajador sigue sirviendo', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1 });
    const mal = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    f.creados[0].fallar(f.creados[0].enviados[0].id, 'boom');
    await expect(mal).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);

    const bien = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    expect(f.creados).toHaveLength(1);
    f.creados[0].responder(f.creados[0].enviados[1].id);
    await expect(bien).resolves.toMatchObject({ guardable: true });
  });

  it('si el trabajador se cae con un trabajo en curso: rechaza ese trabajo, lo retira del pool y el siguiente usa uno nuevo', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1 });
    const perdido = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    const esperando = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    const primero = f.creados[0];
    primero.emit('error', new Error('worker murió'));
    await expect(perdido).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
    expect(primero.terminado).toBe(true);
    expect(f.creados).toHaveLength(2); // el trabajo en cola arrancó en un trabajador nuevo
    f.creados[1].responder(f.creados[1].enviados[0].id);
    await expect(esperando).resolves.toMatchObject({ guardable: true });
  });

  it('un «exit» inesperado de un trabajador ocioso lo retira del pool', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1 });
    const p = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    f.creados[0].responder(f.creados[0].enviados[0].id);
    await p;
    f.creados[0].emit('exit', 1);
    const siguiente = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    expect(f.creados).toHaveLength(2);
    f.creados[1].responder(f.creados[1].enviados[0].id);
    await siguiente;
  });

  it('un «exit» con un trabajo en curso lo rechaza', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1 });
    const p = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    f.creados[0].emit('exit', 1);
    await expect(p).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
  });

  it('tiempo máximo: si el trabajador no responde, lo termina y rechaza', async () => {
    vi.useFakeTimers();
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1, tiempoMaximoMs: 5_000 });
    const p = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    const captura = p.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(f.creados[0].terminado).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await captura).toBeInstanceOf(ErrorTrabajadorCalidad);
    expect(f.creados[0].terminado).toBe(true);
  });

  it('una respuesta a tiempo cancela el temporizador (no se termina un trabajador sano)', async () => {
    vi.useFakeTimers();
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1, tiempoMaximoMs: 5_000 });
    const p = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    f.creados[0].responder(f.creados[0].enviados[0].id);
    await p;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.creados[0].terminado).toBe(false);
  });

  it('si no se puede crear el trabajador, el trabajo se rechaza con ErrorTrabajadorCalidad (no se queda colgado)', async () => {
    const pool = new ValidadorCalidadEnTrabajador({
      crearTrabajador: () => {
        throw new Error('no hay memoria');
      },
    });
    await expect(pool.validar(JPEG_DE_PRUEBA(), 'apaisada')).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
  });

  it('onModuleDestroy termina a todos, rechaza lo que está en curso y lo que espera, y ya no acepta trabajo', async () => {
    const f = fabrica();
    const pool = new ValidadorCalidadEnTrabajador({ ...f, tamano: 1 });
    const enCurso = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    const enCola = pool.validar(JPEG_DE_PRUEBA(), 'apaisada');
    const c1 = enCurso.catch((e: unknown) => e);
    const c2 = enCola.catch((e: unknown) => e);
    await pool.onModuleDestroy();
    expect(f.creados.every((t) => t.terminado)).toBe(true);
    expect(await c1).toBeInstanceOf(ErrorTrabajadorCalidad);
    expect(await c2).toBeInstanceOf(ErrorTrabajadorCalidad);
    await expect(pool.validar(JPEG_DE_PRUEBA(), 'apaisada')).rejects.toBeInstanceOf(ErrorTrabajadorCalidad);
  });

  it.each([
    [{ tamano: 0 }],
    [{ tamano: 1.5 }],
    [{ tamano: Number.NaN }],
    [{ tiempoMaximoMs: 0 }],
    [{ tiempoMaximoMs: -1 }],
  ])('rechaza una configuración no válida %j', (opciones) => {
    expect(() => new ValidadorCalidadEnTrabajador({ ...fabrica(), ...opciones })).toThrow();
  });
});

// --- Con el trabajador REAL ------------------------------------------------------------------------------------------------
// Un Worker no ejecuta TypeScript: se transpilan a una carpeta temporal (dentro de node_modules, ignorada por git) el trabajador y
// lo que importa, y el pool lo abre desde ahí. Es el mismo código que luego compila `nest build` junto a dist.
const BACKEND = resolve(__dirname, '..', '..', '..');
const TEMPORAL = join(BACKEND, 'node_modules', '.hu13-trabajador-test');

function transpilarTrabajador(): string {
  rmSync(TEMPORAL, { recursive: true, force: true });
  const raiz = resolve(__dirname, '..'); // src/inspecciones
  const vistos = new Set<string>();
  const pendientes = [join(__dirname, 'trabajador-calidad.worker.ts')];
  while (pendientes.length > 0) {
    const archivo = pendientes.pop()!;
    if (vistos.has(archivo)) continue;
    vistos.add(archivo);
    const fuente = readFileSync(archivo, 'utf8');
    for (const m of fuente.matchAll(/from\s+'(\.{1,2}\/[^']+)\.js'/g)) pendientes.push(resolve(dirname(archivo), `${m[1]}.ts`));
    const salida = ts.transpileModule(fuente, {
      compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, esModuleInterop: true },
    }).outputText;
    const destino = join(TEMPORAL, archivo.slice(raiz.length + 1).replace(/\.ts$/, '.js'));
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, salida);
  }
  writeFileSync(join(TEMPORAL, 'package.json'), JSON.stringify({ type: 'module' }));
  return join(TEMPORAL, 'infrastructure', 'trabajador-calidad.worker.js');
}

const codificar = (img: ImagenRGBA): Buffer => jpeg.encode({ data: img.datos, width: img.ancho, height: img.alto }, 80).data;

describe('ValidadorCalidadEnTrabajador · con el trabajador real', () => {
  let pool: ValidadorCalidadEnTrabajador;
  let nitida: Buffer;
  let difusa: Buffer;
  let grande: Buffer;

  beforeAll(() => {
    const rutaTrabajador = transpilarTrabajador();
    expect(existsSync(rutaTrabajador)).toBe(true);
    pool = new ValidadorCalidadEnTrabajador({ rutaTrabajador, tamano: 2 });
    const base = texturaNitida(1280, 720, 11);
    nitida = codificar(base);
    difusa = codificar(borrosa(base, 4, 3));
    grande = codificar(texturaNitida(1600, 1200, 5));
  }, 180_000);

  afterAll(async () => {
    await pool?.onModuleDestroy();
    rmSync(TEMPORAL, { recursive: true, force: true });
  });

  it('da el mismo resultado que el validador directo', async () => {
    const directo = await new ValidadorCalidadJpegJs().validar(nitida, 'apaisada');
    const enTrabajador = await pool.validar(nitida, 'apaisada');
    expect(enTrabajador.guardable).toBe(true);
    expect(enTrabajador.aceptable).toBe(directo.aceptable);
    expect(enTrabajador.metricas).toEqual(directo.metricas);
    expect(enTrabajador.limpio!.equals(directo.limpio!)).toBe(true);
    expect(Buffer.isBuffer(enTrabajador.limpio)).toBe(true);
  }, 60_000);

  it('una toma con advertencias vuelve con sus problemas', async () => {
    const r = await pool.validar(difusa, 'apaisada');
    expect(r.guardable).toBe(true);
    expect(r.problemas.map((p) => p.codigo)).toContain('BORROSA');
  }, 60_000);

  it('un archivo malo vuelve como falla dura y el trabajador sigue vivo', async () => {
    const mal = await pool.validar(Buffer.from('esto no es una foto'), 'apaisada');
    expect(mal.guardable).toBe(false);
    expect(mal.fallaDura?.codigo).toBe('FOTO_NO_ES_JPEG');
    const bien = await pool.validar(nitida, 'apaisada');
    expect(bien.guardable).toBe(true);
  }, 60_000);

  it('el búfer del llamador no se desprende', async () => {
    const copia = Buffer.from(nitida);
    await pool.validar(nitida, 'apaisada');
    expect(nitida.byteLength).toBe(copia.byteLength);
    expect(nitida.equals(copia)).toBe(true);
  }, 60_000);

  it('el hilo principal sigue respondiendo mientras se analiza: el bucle no se bloquea', async () => {
    await pool.validar(nitida, 'apaisada'); // calentamiento: los trabajadores ya están cargados
    let ultima = performance.now();
    let mayorRetraso = 0;
    const cronometro = setInterval(() => {
      const ahora = performance.now();
      mayorRetraso = Math.max(mayorRetraso, ahora - ultima);
      ultima = ahora;
    }, 5);
    const inicio = performance.now();
    const [a, b] = await Promise.all([pool.validar(grande, 'apaisada'), pool.validar(grande, 'apaisada')]);
    const duracion = performance.now() - inicio;
    clearInterval(cronometro);
    expect(a.guardable && b.guardable).toBe(true);
    expect(duracion).toBeGreaterThan(100); // el análisis sí es costoso (T19: 120 a 270 ms)…
    // …y aun así el hilo principal no se detuvo. Si el análisis corriera en el hilo principal, el mayor retraso sería casi toda la
    // duración de un análisis (115 a 238 ms, T19). Con la suite en paralelo la máquina puede estar saturada, así que además del tope
    // absoluto se compara contra la duración: bloqueado ≈ 70 % o más; aquí debe quedar muy por debajo.
    expect(mayorRetraso).toBeLessThan(120);
    expect(mayorRetraso).toBeLessThan(duracion * 0.35);
  }, 90_000);
});
