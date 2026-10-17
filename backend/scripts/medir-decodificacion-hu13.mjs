// HU13 · T19: mide el costo de decodificar y medir una foto con jpeg-js, con fotos SINTÉTICAS del tamaño que sube la app
// (lado largo 1600 a 1920 px, JPEG calidad 0,8). Sirve para decidir dónde corre el análisis (hilo principal con semáforo o
// worker_threads): la regla está en specs/HU13-fotos-guiadas/design.md §6.6.
//
// Uso (desde backend/), con el backend compilado a una carpeta temporal para NO tocar dist (que está montado en Docker):
//   npx tsc -p tsconfig.build.json --outDir node_modules/.hu13-medicion --incremental false
//   node scripts/medir-decodificacion-hu13.mjs node_modules/.hu13-medicion [--iteraciones=30]
// También sirve con el `dist` ya construido: node scripts/medir-decodificacion-hu13.mjs dist
//
// SOLO CPU LOCAL: no usa red, no toca la base ni Storage, no escribe archivos. Imprime el modelo de CPU y la versión de Node.
import os from 'node:os';
import { join, resolve } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import jpeg from 'jpeg-js';

const argumentos = process.argv.slice(2);
const carpeta = resolve(argumentos.find((a) => !a.startsWith('--')) ?? 'dist');
const iteraciones = Number((argumentos.find((a) => a.startsWith('--iteraciones=')) ?? '--iteraciones=30').split('=')[1]);
if (!Number.isInteger(iteraciones) || iteraciones < 5) throw new Error('--iteraciones debe ser un entero de 5 o más');

const cargar = (rel) => import(pathToFileURL(join(carpeta, rel)).href);
const { analizarJpeg } = await cargar('inspecciones/infrastructure/analizador-jpeg.js');
const { evaluarCalidad } = await cargar('inspecciones/domain/metricas-imagen.js');
const { ValidadorCalidadJpegJs } = await cargar('inspecciones/infrastructure/validador-calidad-jpegjs.js');
const { LIMITES_ARCHIVO } = await cargar('inspecciones/domain/umbrales-calidad.js');
const sinteticas = await cargar('inspecciones/testing/imagenes-sinteticas.js');

const codificar = (img) => jpeg.encode({ data: img.datos, width: img.ancho, height: img.alto }, 80).data;
const percentil = (valores, p) => {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length, Math.max(1, Math.ceil((p * orden.length) / 100))) - 1];
};
const redondear = (n) => Math.round(n * 10) / 10;

// Tres contenidos por tamaño: ruido (peor caso para el decodificador), textura suave y superficie lisa con detalle (lo habitual
// en una carrocería).
const tamanos = [
  [1600, 900],
  [1600, 1200],
  [1920, 1080],
];
const contenidos = {
  ruido: (w, h) => sinteticas.texturaNitida(w, h, 7),
  suave: (w, h) => sinteticas.borrosa(sinteticas.texturaNitida(w, h, 7), 2, 2),
  'lisa con detalle': (w, h) => sinteticas.superficieLisaNitida(w, h, [200, 200, 200]),
};

console.log('=== HU13 · T19 · costo de decodificar y medir una foto ===');
console.log(`CPU: ${os.cpus()[0].model.trim()} (${os.cpus().length} hilos) · RAM: ${Math.round(os.totalmem() / 1e9)} GB · SO: ${process.platform} ${process.arch}`);
console.log(`Node: ${process.version} · jpeg-js: ${jpeg.decode ? '0.4.4 (instalado)' : '?'} · iteraciones por caso: ${iteraciones} (+3 de calentamiento)`);
console.log(`Límites del decodificador: ${LIMITES_ARCHIVO.maxMegapixeles} MP / ${LIMITES_ARCHIVO.maxMemoriaMB} MB`);
console.log('Preparando imágenes sintéticas…');

const opciones = {
  useTArray: true,
  formatAsRGBA: true,
  maxResolutionInMP: LIMITES_ARCHIVO.maxMegapixeles,
  maxMemoryUsageInMB: LIMITES_ARCHIVO.maxMemoriaMB,
};

const resultados = [];
for (const [ancho, alto] of tamanos) {
  for (const [nombre, generar] of Object.entries(contenidos)) {
    const archivo = codificar(generar(ancho, alto));
    const analisis = analizarJpeg(archivo);
    if (!analisis.ok) throw new Error(`El JPEG de prueba ${ancho}x${alto} ${nombre} no pasó el analizador: ${analisis.codigo}`);

    const tAnalisis = [];
    const tDecodificar = [];
    const tMetricas = [];
    let rssPico = 0;
    for (let i = 0; i < iteraciones + 3; i += 1) {
      const t0 = performance.now();
      const a = analizarJpeg(archivo);
      const t1 = performance.now();
      const pix = jpeg.decode(a.limpio, opciones);
      const t2 = performance.now();
      evaluarCalidad({ ancho: pix.width, alto: pix.height, datos: pix.data }, 'apaisada');
      const t3 = performance.now();
      rssPico = Math.max(rssPico, process.memoryUsage().rss);
      if (i >= 3) {
        tAnalisis.push(t1 - t0);
        tDecodificar.push(t2 - t1);
        tMetricas.push(t3 - t2);
      }
    }
    const totales = tAnalisis.map((v, i) => v + tDecodificar[i] + tMetricas[i]);

    // Bloqueo real del bucle de eventos al validar de punta a punta (la API que usará el servidor).
    const validador = new ValidadorCalidadJpegJs();
    const retraso = monitorEventLoopDelay({ resolution: 5 });
    retraso.enable();
    for (let i = 0; i < Math.min(10, iteraciones); i += 1) {
      await validador.validar(archivo, 'apaisada');
      await new Promise((r) => setImmediate(r));
    }
    retraso.disable();

    resultados.push({
      tamano: `${ancho}x${alto}`,
      contenido: nombre,
      jpegKB: Math.round(archivo.length / 1024),
      analizarMs: { p50: redondear(percentil(tAnalisis, 50)), p95: redondear(percentil(tAnalisis, 95)) },
      decodificarMs: { p50: redondear(percentil(tDecodificar, 50)), p95: redondear(percentil(tDecodificar, 95)) },
      metricasMs: { p50: redondear(percentil(tMetricas, 50)), p95: redondear(percentil(tMetricas, 95)) },
      totalMs: { p50: redondear(percentil(totales, 50)), p95: redondear(percentil(totales, 95)), max: redondear(Math.max(...totales)) },
      bucleBloqueadoMaxMs: redondear(retraso.max / 1e6),
      rssPicoMB: Math.round(rssPico / 1048576),
    });
  }
}

console.log('\nTamaño     | contenido        | JPEG KB | analizar p95 | decodificar p50/p95 | métricas p50/p95 | TOTAL p50 / p95 / máx (ms) | bucle bloqueado máx | RSS pico');
for (const r of resultados) {
  console.log(
    `${r.tamano.padEnd(10)} | ${r.contenido.padEnd(16)} | ${String(r.jpegKB).padStart(7)} | ${String(r.analizarMs.p95).padStart(12)} | ${`${r.decodificarMs.p50} / ${r.decodificarMs.p95}`.padStart(19)} | ${`${r.metricasMs.p50} / ${r.metricasMs.p95}`.padStart(16)} | ${`${r.totalMs.p50} / ${r.totalMs.p95} / ${r.totalMs.max}`.padStart(26)} | ${`${r.bucleBloqueadoMaxMs} ms`.padStart(19)} | ${r.rssPicoMB} MB`,
  );
}

const peor = resultados.reduce((a, b) => (b.totalMs.p95 > a.totalMs.p95 ? b : a));
const p95 = peor.totalMs.p95;
const decision = p95 > 100 ? 'worker_threads (p95 > 100 ms)' : p95 >= 50 ? 'worker_threads (p95 entre 50 y 100 ms: el servidor real puede ser más lento)' : 'hilo principal con semáforo de 2 solo para memoria (p95 < 50 ms)';
console.log(`\nPeor p95 de TODO el análisis: ${p95} ms (${peor.tamano}, ${peor.contenido}).`);
console.log(`Regla del diseño §6.6 → ${decision}`);
console.log('\nJSON:' + JSON.stringify({ cpu: os.cpus()[0].model.trim(), hilos: os.cpus().length, node: process.version, iteraciones, resultados, peorP95Ms: p95, decision }));
