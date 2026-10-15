// HU13 · T60: calibración de los umbrales de calidad con fotos REALES. Lee una carpeta que tú indicas (FUERA del repositorio),
// prepara cada foto como lo hace la app antes de subirla (lado largo 1600, JPEG calidad 0,8, sin EXIF), la mide con el mismo
// validador que usa el backend y muestra métricas y veredicto con los umbrales actuales.
//
// Uso (desde backend/), con el backend compilado (dist, o una carpeta temporal como en medir-decodificacion-hu13.mjs):
//   node scripts/calibrar-calidad-hu13.mjs <carpeta-con-fotos> [--dist=dist] [--orientacion=cualquiera|apaisada|vertical] [--ignorar-resolucion]
//
// --ignorar-resolucion: para fotos pequeñas (p. ej. bajadas de internet) que la regla de resolución rechazaría: mide solo nitidez y
// exposición, sin avisar por resolución. No sustituye la prueba con fotos de cámara.
//
// Nombres: si empiezan por «buena» o «mala» (p. ej. buena_frente.jpg, mala_borrosa.jpg) el script compara el veredicto con lo que
// esperas y propone un umbral de nitidez cuando buenas y malas se separan. Sin prefijo, solo muestra las métricas.
//
// SOLO LECTURA: no copia, no sube, no escribe archivos, no usa red ni base. Todo sale por la salida estándar.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import jpeg from 'jpeg-js';
import { estaDentroDe, esperadoPorNombre, reducirRGBA, resumirNitidez } from './calibrar-hu13.mjs';

const argumentos = process.argv.slice(2);
const opcion = (nombre, porDefecto) => (argumentos.find((a) => a.startsWith(`--${nombre}=`)) ?? `--${nombre}=${porDefecto}`).split('=')[1];
const posicional = argumentos.find((a) => !a.startsWith('--'));
if (!posicional) {
  console.error('Uso: node scripts/calibrar-calidad-hu13.mjs <carpeta-con-fotos> [--dist=dist] [--orientacion=cualquiera|apaisada|vertical]');
  process.exit(1);
}

const raizRepo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const carpeta = resolve(posicional);
if (estaDentroDe(carpeta, raizRepo)) {
  console.error(`La carpeta de fotos está dentro del repositorio (${raizRepo}). Usa una carpeta FUERA de él: las fotos reales no se versionan.`);
  process.exit(1);
}
const ignorarResolucion = argumentos.includes('--ignorar-resolucion');
const orientacion = opcion('orientacion', 'cualquiera');
if (!['cualquiera', 'apaisada', 'vertical'].includes(orientacion)) {
  console.error('--orientacion debe ser cualquiera, apaisada o vertical');
  process.exit(1);
}
const dist = resolve(opcion('dist', 'dist'));
const cargar = (rel) => import(pathToFileURL(join(dist, rel)).href);
const { ValidadorCalidadJpegJs } = await cargar('inspecciones/infrastructure/validador-calidad-jpegjs.js');
const { evaluarCalidad } = await cargar('inspecciones/domain/metricas-imagen.js');
const { UMBRALES_CALIDAD, UMBRALES_PROVISIONALES } = await cargar('inspecciones/domain/umbrales-calidad.js');

const LADO_LARGO_APP = 1600;
const CALIDAD_APP = 80;
const archivos = readdirSync(carpeta)
  .filter((n) => ['.jpg', '.jpeg'].includes(extname(n).toLowerCase()))
  .sort();
if (archivos.length === 0) {
  console.error(`No hay archivos .jpg/.jpeg en ${carpeta}`);
  process.exit(1);
}

console.log('=== HU13 · T60 · calibración de calidad con fotos reales ===');
console.log(`Carpeta: ${carpeta} · ${archivos.length} fotos · orientación esperada: ${orientacion}${ignorarResolucion ? ' · SIN regla de resolución' : ''}`);
console.log(`Umbrales actuales${UMBRALES_PROVISIONALES ? ' (PROVISIONALES)' : ''}: ${JSON.stringify(UMBRALES_CALIDAD)}`);
console.log('Cada foto se reduce a lado largo 1600 y se re-codifica a JPEG 0,8 sin EXIF, como en la app. La rotación EXIF no se aplica aquí.');
console.log('');

const validador = new ValidadorCalidadJpegJs();
const filas = [];
for (const nombre of archivos) {
  const esperado = esperadoPorNombre(nombre);
  const fila = { nombre, esperado, nitidez: null, veredicto: '' };
  try {
    // Las fotos de cámara pueden pasar de 6 MP: aquí el límite es holgado porque la app las reduce antes de subir.
    const original = jpeg.decode(readFileSync(join(carpeta, nombre)), { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 64, maxMemoryUsageInMB: 1024 });
    const chica = reducirRGBA(original.data, original.width, original.height, LADO_LARGO_APP);
    const preparada = jpeg.encode({ data: chica.datos, width: chica.ancho, height: chica.alto }, CALIDAD_APP).data;
    const r = ignorarResolucion
      ? evaluarCalidad({ ancho: chica.ancho, alto: chica.alto, datos: chica.datos }, orientacion, { ...UMBRALES_CALIDAD, ladoLargoMinimo: 0, ladoLargoAdvertencia: 0 })
      : await validador.validar(Buffer.from(preparada), orientacion);
    const m = r.metricas;
    fila.nitidez = m?.nitidez ?? null;
    fila.linea = m
      ? `${m.ancho}x${m.alto}  nitidez=${m.nitidez === null ? '-' : m.nitidez.toFixed(1)}  maxVar=${m.maxVarianza === null ? '-' : m.maxVarianza.toFixed(1)}  oscuros=${m.oscuros === null ? '-' : (m.oscuros * 100).toFixed(1) + '%'}  claros=${m.claros === null ? '-' : (m.claros * 100).toFixed(1) + '%'}`
      : '(sin métricas)';
    fila.veredicto = r.fallaDura ? `RECHAZADA ${r.fallaDura.codigo}` : r.aceptable ? 'ACEPTABLE' : `AVISOS ${r.problemas.map((p) => p.codigo).join(',')}`;
  } catch (e) {
    fila.linea = '';
    fila.veredicto = `ILEGIBLE (${e instanceof Error ? e.message : 'error'})`;
  }
  const acuerdo =
    esperado === null ? '' : (esperado === 'buena') === (fila.veredicto === 'ACEPTABLE') ? '  ✔ coincide' : `  ✖ esperaba «${esperado}»`;
  console.log(`${basename(nombre).padEnd(34)} ${fila.linea}\n${' '.repeat(34)} → ${fila.veredicto}${acuerdo}`);
  filas.push(fila);
}

console.log('');
const resumen = resumirNitidez(filas);
const etiquetadas = filas.filter((f) => f.esperado !== null);
const desacuerdos = etiquetadas.filter((f) => (f.esperado === 'buena') !== (f.veredicto === 'ACEPTABLE')).length;
console.log(`Etiquetadas: ${etiquetadas.length} (${resumen.buenas} buenas, ${resumen.malas} malas) · desacuerdos con los umbrales actuales: ${desacuerdos}`);
if (resumen.buenas && resumen.malas) {
  console.log(`Nitidez: la menor de las buenas = ${resumen.minBuenas?.toFixed(1)} · la mayor de las malas = ${resumen.maxMalas?.toFixed(1)}`);
  console.log(
    resumen.separables
      ? `Se separan limpio: nitidezMin sugerido (media geométrica) ≈ ${resumen.sugerido} (hoy ${UMBRALES_CALIDAD.nitidezMin}). Revisa a mano las fotos de carros lisos antes de adoptarlo.`
      : 'Buenas y malas se traslapan en nitidez: no se puede fijar un solo umbral; mira las fotos en desacuerdo una por una.',
  );
} else {
  console.log('Para proponer un umbral de nitidez nombra las fotos con prefijo buena_ / mala_.');
}
