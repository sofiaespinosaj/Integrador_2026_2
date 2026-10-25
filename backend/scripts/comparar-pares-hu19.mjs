// HU19 · T15 · RH19-32, RH19-33 — Guion de CALIBRACIÓN del prompt `comparativo-v1` (design §11.3). Corre el comparador contra PARES inicial/final que una
// persona marcó y mide: cuántas diferencias reales detecta, cuántos pares SIN cambios dan un falso positivo (con luz, suciedad o reflejos distintos),
// cuántas respuestas son válidas, y cuánto cuesta y tarda. Emite un veredicto con umbrales que se pasan como ARGUMENTOS (los fija Sofía tras los primeros
// casos reales; los de partida son provisionales). La privacidad del proveedor se INFORMA pero no bloquea el uso con fotos de prueba (RH19-34).
//
// NO SE EJECUTA SIN TU AUTORIZACIÓN: las llamadas reales cuestan dinero y mandan las fotos de prueba a un proveedor externo. Claude NO lo ejecuta.
//
// Uso (desde backend/, con el backend compilado: `npm run build` deja el comparador en dist):
//   node scripts/comparar-pares-hu19.mjs <carpeta-fuera-del-repo>
//        → EN SECO (por defecto): valida las fotos y los manifiestos y muestra el plan (casos, pares, llamadas y costo máximo). NO llama a nadie ni
//          lee la configuración del proveedor.
//   node scripts/comparar-pares-hu19.mjs <carpeta> --llamadas-reales --confirmo
//        → llama de verdad al proveedor configurado en backend/.env (VISION_BASE_URL, VISION_MODEL y VISION_API_KEY) y calcula las métricas.
// Opciones: --dist=<carpeta del build> (por defecto dist) · --maximo-llamadas=<n> (por defecto 80) · --min-deteccion=<%> (70) · --max-falsos-positivos=<%> (10)
//           · --min-validas=<%> (95) · --precio-usd-por-millon=<n> (opcional: sin él el costo sale «n/d»).
//
// Carpeta de entrada (FUERA del repositorio; el guion se niega a leerla si está dentro): una subcarpeta por caso con sus .jpg y un `verdad.json`:
//   { "pares": [ { "angulo": "frontal", "inicial": "frontal_A.jpg", "final": "frontal_B.jpg",
//                  "diferencias": [ { "tipo": "rayon" } ], "etiquetas": ["luz_distinta"] } ] }
//   `diferencias` vacía = el par NO tiene cambios reales (la IA no debería reportar nada). `etiquetas` (opcional) marca por qué es difícil el par:
//   luz_distinta · suciedad_que_se_va · reflejos_sombras · encuadre_distinto.
//
// SEGURIDAD: solo lectura. No escribe archivos ni toca la base ni Storage. La llave solo vive en el entorno y no se imprime; las fotos y las respuestas del
// modelo no se imprimen ni se guardan (solo métricas y códigos). Las fotos se limpian (sin EXIF) como en producción antes de enviarse.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { ErrorComparativa, rechazarCarpetaDelRepo } from './comparar-detectores-hu15.mjs';

export { ErrorComparativa, rechazarCarpetaDelRepo };

export const TIPOS = ['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'];
export const ETIQUETAS_VALIDAS = ['luz_distinta', 'suciedad_que_se_va', 'reflejos_sombras', 'encuadre_distinto'];
// Umbrales de PARTIDA (RH19-32): provisionales; Sofía los fija tras los primeros casos reales y los pasa como argumentos.
export const UMBRALES_POR_DEFECTO = Object.freeze({ minDeteccionPct: 70, maxFalsosPositivosPct: 10, minValidasPct: 95 });
export const LIMITES_ENTRADA = Object.freeze({ maxCasos: 30, maxParesPorCaso: 20, maxParesTotal: 120, maxBytesFoto: 10 * 1024 * 1024, maxDiferenciasPorPar: 20 });
// Estimado de peor caso por par (el mismo de LIMITES_COMPARATIVO): 2 imágenes de 1 024 + prompt 700 + salida 1 500.
export const TOKENS_PEOR_CASO_POR_PAR = 2 * 1024 + 700 + 1500;

const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const ANGULO = /^[a-z_]{1,50}$/;

// ------------------------------------------------------------------------------------------------------------------------------ entrada
export function validarManifiesto(bruto, nombreCaso) {
  const donde = `${nombreCaso}/verdad.json`;
  if (!esObjeto(bruto) || !Array.isArray(bruto.pares) || bruto.pares.length === 0) throw new ErrorComparativa(`${donde}: debe tener una lista «pares» con al menos un par`);
  if (bruto.pares.length > LIMITES_ENTRADA.maxParesPorCaso) throw new ErrorComparativa(`${donde}: demasiados pares (máximo ${LIMITES_ENTRADA.maxParesPorCaso})`);
  const vistos = new Set();
  return bruto.pares.map((p, i) => {
    const par = `${donde} par ${i + 1}`;
    if (!esObjeto(p)) throw new ErrorComparativa(`${par}: no es un objeto`);
    if (typeof p.angulo !== 'string' || !ANGULO.test(p.angulo)) throw new ErrorComparativa(`${par}: «angulo» no es válido`);
    if (vistos.has(p.angulo)) throw new ErrorComparativa(`${par}: el ángulo ${p.angulo} está repetido en el caso`);
    vistos.add(p.angulo);
    for (const campo of ['inicial', 'final']) {
      if (typeof p[campo] !== 'string' || !/^[\w.-]+\.jpe?g$/i.test(p[campo])) throw new ErrorComparativa(`${par}: «${campo}» debe ser el nombre de un .jpg dentro del caso`);
    }
    if (!Array.isArray(p.diferencias) || p.diferencias.length > LIMITES_ENTRADA.maxDiferenciasPorPar) throw new ErrorComparativa(`${par}: «diferencias» debe ser una lista (vacía si el par no tiene cambios)`);
    const diferencias = p.diferencias.map((d) => {
      if (!esObjeto(d) || !TIPOS.includes(d.tipo)) throw new ErrorComparativa(`${par}: una diferencia tiene un «tipo» que no es de la lista (${TIPOS.join(', ')})`);
      return { tipo: d.tipo };
    });
    const etiquetas = p.etiquetas === undefined ? [] : p.etiquetas;
    if (!Array.isArray(etiquetas) || etiquetas.some((e) => !ETIQUETAS_VALIDAS.includes(e))) throw new ErrorComparativa(`${par}: «etiquetas» solo admite ${ETIQUETAS_VALIDAS.join(', ')}`);
    return { angulo: p.angulo, inicial: p.inicial, final: p.final, diferencias, etiquetas };
  });
}

export function leerCasos(carpeta) {
  let nombres;
  try {
    nombres = readdirSync(carpeta).filter((n) => statSync(join(carpeta, n)).isDirectory()).sort();
  } catch {
    throw new ErrorComparativa('No se pudo leer la carpeta de pares');
  }
  if (nombres.length === 0) throw new ErrorComparativa('La carpeta no tiene ningún caso (una subcarpeta por caso)');
  if (nombres.length > LIMITES_ENTRADA.maxCasos) throw new ErrorComparativa(`Demasiados casos (máximo ${LIMITES_ENTRADA.maxCasos})`);
  const casos = nombres.map((nombre) => {
    const ruta = join(carpeta, nombre);
    const archivo = join(ruta, 'verdad.json');
    if (!existsSync(archivo)) throw new ErrorComparativa(`${nombre}: falta verdad.json`);
    let bruto;
    try {
      bruto = JSON.parse(readFileSync(archivo, 'utf8'));
    } catch {
      throw new ErrorComparativa(`${nombre}/verdad.json: no es JSON válido`);
    }
    const pares = validarManifiesto(bruto, nombre);
    for (const p of pares) {
      for (const campo of ['inicial', 'final']) {
        const foto = join(ruta, p[campo]);
        if (!existsSync(foto)) throw new ErrorComparativa(`${nombre}: no existe la foto ${p[campo]}`);
        const { size } = statSync(foto);
        if (size === 0 || size > LIMITES_ENTRADA.maxBytesFoto) throw new ErrorComparativa(`${nombre}: la foto ${p[campo]} está vacía o pesa más de ${LIMITES_ENTRADA.maxBytesFoto / 1024 / 1024} MB`);
        const cabecera = readFileSync(foto).subarray(0, 2);
        if (cabecera[0] !== 0xff || cabecera[1] !== 0xd8) throw new ErrorComparativa(`${nombre}: ${p[campo]} no es un JPEG`);
      }
    }
    return { nombre, ruta, pares };
  });
  const total = casos.reduce((s, c) => s + c.pares.length, 0);
  if (total > LIMITES_ENTRADA.maxParesTotal) throw new ErrorComparativa(`Demasiados pares en total (máximo ${LIMITES_ENTRADA.maxParesTotal})`);
  return casos;
}

// ------------------------------------------------------------------------------------------------------------------------------ argumentos
const PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/;

function leerPorcentaje(valor, nombre, porDefecto) {
  if (valor === undefined) return porDefecto;
  if (typeof valor !== 'string' || !PORCENTAJE.test(valor) || Number(valor) > 100) throw new ErrorComparativa(`${nombre} debe ser un porcentaje entre 0 y 100`);
  return Number(valor);
}

export function leerArgumentos(argv) {
  const opciones = {};
  let carpeta = null;
  const conocidos = ['--dist', '--maximo-llamadas', '--min-deteccion', '--max-falsos-positivos', '--min-validas', '--precio-usd-por-millon'];
  for (const arg of argv) {
    if (arg === '--llamadas-reales' || arg === '--confirmo') opciones[arg] = true;
    else if (arg.startsWith('--') && arg.includes('=') && conocidos.includes(arg.slice(0, arg.indexOf('=')))) opciones[arg.slice(0, arg.indexOf('='))] = arg.slice(arg.indexOf('=') + 1);
    else if (!arg.startsWith('--') && carpeta === null) carpeta = arg;
    else throw new ErrorComparativa('Argumento no permitido. Uso: <carpeta> [--llamadas-reales --confirmo] [--dist=dist] [--maximo-llamadas=80] [--min-deteccion=70] [--max-falsos-positivos=10] [--min-validas=95] [--precio-usd-por-millon=n]. Las llaves y URLs van SOLO en el entorno.');
  }
  if (carpeta === null) throw new ErrorComparativa('Falta la carpeta de pares (fuera del repositorio)');
  const reales = opciones['--llamadas-reales'] === true;
  if (reales && opciones['--confirmo'] !== true) throw new ErrorComparativa('Las llamadas reales cuestan dinero y mandan fotos a un proveedor: agrega --confirmo para autorizarlas');
  if (!reales && opciones['--confirmo'] === true) throw new ErrorComparativa('--confirmo solo se usa con --llamadas-reales');
  const maximo = opciones['--maximo-llamadas'] === undefined ? 80 : Number(opciones['--maximo-llamadas']);
  if (!Number.isInteger(maximo) || maximo < 1 || maximo > 500) throw new ErrorComparativa('--maximo-llamadas debe ser un entero entre 1 y 500');
  const precioBruto = opciones['--precio-usd-por-millon'];
  const precio = precioBruto === undefined ? null : Number(precioBruto);
  if (precio !== null && (!Number.isFinite(precio) || precio <= 0 || precio > 1000)) throw new ErrorComparativa('--precio-usd-por-millon debe ser un número mayor que 0');
  return {
    carpeta,
    dist: opciones['--dist'] ?? 'dist',
    reales,
    maximo,
    precio,
    umbrales: {
      minDeteccionPct: leerPorcentaje(opciones['--min-deteccion'], '--min-deteccion', UMBRALES_POR_DEFECTO.minDeteccionPct),
      maxFalsosPositivosPct: leerPorcentaje(opciones['--max-falsos-positivos'], '--max-falsos-positivos', UMBRALES_POR_DEFECTO.maxFalsosPositivosPct),
      minValidasPct: leerPorcentaje(opciones['--min-validas'], '--min-validas', UMBRALES_POR_DEFECTO.minValidasPct),
    },
  };
}

// ------------------------------------------------------------------------------------------------------------------------------ métricas
// `resultado`: { ok, diferencias: [{ tipo, confianza }], tokens, ms, causa? } — el resultado de UNA llamada ya validada (ok=false si falló o no se pudo validar).
export function evaluarPar(par, resultado) {
  const cambioReal = par.diferencias.length > 0;
  const reportadas = resultado.ok ? resultado.diferencias : [];
  const tiposReales = new Set(par.diferencias.map((d) => d.tipo));
  return {
    angulo: par.angulo,
    etiquetas: par.etiquetas,
    valido: resultado.ok === true,
    cambioReal,
    detectado: cambioReal && reportadas.length > 0,
    tipoCoincide: cambioReal && reportadas.some((d) => tiposReales.has(d.tipo)),
    falsoPositivo: !cambioReal && reportadas.length > 0,
    falsoPositivoConfianzaAlta: !cambioReal && reportadas.some((d) => d.confianza >= 0.75),
    tokens: Number.isFinite(resultado.tokens) ? resultado.tokens : 0,
    ms: Number.isFinite(resultado.ms) ? resultado.ms : 0,
  };
}

const pct = (parte, total) => (total === 0 ? null : Math.round((parte * 1000) / total) / 10);

export function costoUsd(tokens, precioUsdPorMillon) {
  return precioUsdPorMillon === null || precioUsdPorMillon === undefined ? null : (tokens * precioUsdPorMillon) / 1_000_000;
}

export function resumir(evaluaciones, precioUsdPorMillon = null) {
  const conCambio = evaluaciones.filter((e) => e.cambioReal);
  const sinCambio = evaluaciones.filter((e) => !e.cambioReal);
  const tokens = evaluaciones.reduce((s, e) => s + e.tokens, 0);
  const porEtiqueta = {};
  for (const etiqueta of ETIQUETAS_VALIDAS) {
    const grupo = sinCambio.filter((e) => e.etiquetas.includes(etiqueta));
    if (grupo.length > 0) porEtiqueta[etiqueta] = { pares: grupo.length, falsosPositivos: grupo.filter((e) => e.falsoPositivo).length, falsosPositivosPct: pct(grupo.filter((e) => e.falsoPositivo).length, grupo.length) };
  }
  return {
    pares: evaluaciones.length,
    conCambioReal: conCambio.length,
    detectados: conCambio.filter((e) => e.detectado).length,
    deteccionPct: pct(conCambio.filter((e) => e.detectado).length, conCambio.length),
    tipoCoincideDeLosDetectados: conCambio.filter((e) => e.detectado && e.tipoCoincide).length,
    sinCambio: sinCambio.length,
    falsosPositivos: sinCambio.filter((e) => e.falsoPositivo).length,
    falsosPositivosPct: pct(sinCambio.filter((e) => e.falsoPositivo).length, sinCambio.length),
    falsosPositivosConfianzaAlta: sinCambio.filter((e) => e.falsoPositivoConfianzaAlta).length,
    respuestasValidas: evaluaciones.filter((e) => e.valido).length,
    validasPct: pct(evaluaciones.filter((e) => e.valido).length, evaluaciones.length),
    tokens,
    msPromedio: evaluaciones.length === 0 ? 0 : Math.round(evaluaciones.reduce((s, e) => s + e.ms, 0) / evaluaciones.length),
    costoUsd: costoUsd(tokens, precioUsdPorMillon),
    porEtiqueta,
  };
}

// Veredicto de CALIDAD (RH19-32). 'incompleto' si faltan pares con cambios reales o pares sin cambios (no se puede medir una de las dos cosas).
export function decidirVeredicto(resumen, umbrales = UMBRALES_POR_DEFECTO) {
  const motivos = [];
  if (resumen.pares === 0) return { veredicto: 'sin_datos', motivos: ['no hubo pares'] };
  if (resumen.conCambioReal === 0) motivos.push('no hay pares con diferencias reales: no se puede medir la detección');
  if (resumen.sinCambio === 0) motivos.push('no hay pares sin cambios: no se pueden medir los falsos positivos');
  if (motivos.length > 0) return { veredicto: 'incompleto', motivos };
  if (resumen.deteccionPct < umbrales.minDeteccionPct) motivos.push(`detección ${resumen.deteccionPct} % < ${umbrales.minDeteccionPct} %`);
  if (resumen.falsosPositivosPct > umbrales.maxFalsosPositivosPct) motivos.push(`falsos positivos ${resumen.falsosPositivosPct} % > ${umbrales.maxFalsosPositivosPct} %`);
  if (resumen.validasPct < umbrales.minValidasPct) motivos.push(`respuestas válidas ${resumen.validasPct} % < ${umbrales.minValidasPct} %`);
  return motivos.length === 0 ? { veredicto: 'apto', motivos: [] } : { veredicto: 'no_apto', motivos };
}

// La privacidad se INFORMA, no bloquea (RH19-34): con fotos de prueba y cuentas propias se puede usar sin la respuesta del proveedor.
export function estadoPrivacidad(env) {
  return env.COMPARAR_PRIVACIDAD_VERIFICADA?.trim().toLowerCase() === 'si' ? 'verificada' : 'no_verificada';
}

const fmt = (v, sufijo = '') => (v === null || v === undefined ? 'n/d' : `${v}${sufijo}`);

export function lineasDeInforme(resumen, decision, privacidad) {
  const l = [
    `  pares: ${resumen.pares} (${resumen.conCambioReal} con diferencias reales, ${resumen.sinCambio} sin cambios)`,
    `  detección: ${resumen.detectados} de ${resumen.conCambioReal} (${fmt(resumen.deteccionPct, ' %')}) · el tipo coincide en ${resumen.tipoCoincideDeLosDetectados} de los detectados (dato aparte)`,
    `  falsos positivos en pares sin cambios: ${resumen.falsosPositivos} de ${resumen.sinCambio} (${fmt(resumen.falsosPositivosPct, ' %')}) · con confianza alta: ${resumen.falsosPositivosConfianzaAlta}`,
    `  respuestas válidas: ${resumen.respuestasValidas} de ${resumen.pares} (${fmt(resumen.validasPct, ' %')})`,
    `  tokens: ${resumen.tokens} · tiempo medio por par: ${resumen.msPromedio} ms · costo: ${resumen.costoUsd === null ? 'n/d' : `US$ ${resumen.costoUsd.toFixed(4)}`}`,
  ];
  for (const [etiqueta, g] of Object.entries(resumen.porEtiqueta)) l.push(`  · pares sin cambios «${etiqueta}»: ${g.falsosPositivos} falsos positivos de ${g.pares} (${fmt(g.falsosPositivosPct, ' %')})`);
  l.push(`  VEREDICTO DE CALIDAD: ${decision.veredicto.toUpperCase()}${decision.motivos.length > 0 ? ` — ${decision.motivos.join('; ')}` : ''}`);
  l.push(`  Privacidad del proveedor: ${privacidad === 'verificada' ? 'verificada por escrito' : 'NO verificada (solo fotos de prueba y cuentas propias, RH19-34)'}. No bloquea este veredicto.`);
  return l;
}

// ------------------------------------------------------------------------------------------------------------------------------ ejecución
export function planDeEjecucion(casos) {
  const pares = casos.reduce((s, c) => s + c.pares.length, 0);
  return { casos: casos.length, pares, llamadas: pares, tokensMaximos: pares * TOKENS_PEOR_CASO_POR_PAR };
}

// Una llamada ya validada: el comparador y el validador se INYECTAN (en producción son los de dist; en las pruebas, simulados).
export async function medirPar({ comparar, validar, jpegInicial, jpegFinal, versionPrompt, ahora = () => performance.now() }) {
  const t0 = ahora();
  const salida = await comparar({ par: { inicial: jpegInicial, final: jpegFinal }, versionPrompt });
  const ms = ahora() - t0;
  if (!salida.ok) return { ok: false, causa: salida.causa, diferencias: [], tokens: salida.tokens ?? 0, ms };
  const validado = validar(salida.textoRespuesta);
  if (!validado.ok) return { ok: false, causa: validado.fallo, diferencias: [], tokens: salida.tokens, ms };
  return { ok: true, diferencias: validado.diferencias.map((d) => ({ tipo: d.tipo, confianza: d.confianza })), tokens: salida.tokens, ms };
}

async function principal() {
  const args = leerArgumentos(process.argv.slice(2));
  try {
    process.loadEnvFile('.env');
  } catch {
    // sin archivo .env: no pasa nada
  }
  const raizRepo = resolve(import.meta.dirname, '..', '..');
  rechazarCarpetaDelRepo(args.carpeta, raizRepo);
  const casos = leerCasos(args.carpeta);
  const plan = planDeEjecucion(casos);
  const maxUsd = costoUsd(plan.tokensMaximos, args.precio);

  console.log(`\n=== HU19 · calibración del prompt de comparación (${args.reales ? 'LLAMADAS REALES' : 'EN SECO: no se llama a nadie'}) ===`);
  console.log(`Casos: ${plan.casos} · pares: ${plan.pares} · llamadas: ${plan.llamadas} · tokens de peor caso: ${plan.tokensMaximos} · costo máximo: ${maxUsd === null ? 'n/d (sin --precio-usd-por-millon)' : `US$ ${maxUsd.toFixed(4)}`}`);
  if (plan.llamadas > args.maximo) throw new ErrorComparativa(`El plan hace ${plan.llamadas} llamadas y el máximo es ${args.maximo}: súbelo con --maximo-llamadas solo si lo autorizas`);
  if (!args.reales) {
    console.log('\nEn seco: no se llamó a ningún proveedor ni se leyó su configuración. Para correr de verdad: --llamadas-reales --confirmo (cuestan dinero y mandan las fotos de prueba al proveedor).');
    return;
  }
  const faltan = ['VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY'].filter((v) => !process.env[v]?.trim());
  if (faltan.length > 0) throw new ErrorComparativa(`Falta configuración en el entorno: ${faltan.join(', ')}`);
  let url;
  try {
    url = new URL(process.env.VISION_BASE_URL.trim());
  } catch {
    throw new ErrorComparativa('VISION_BASE_URL no es una dirección válida');
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') throw new ErrorComparativa('VISION_BASE_URL debe ser https y sin usuario ni clave');

  const cargar = (rel) => import(pathToFileURL(join(resolve(args.dist), rel)).href);
  const { ComparadorCompatibleOpenAi } = await cargar('reportes-comparativo/infrastructure/comparador.compatible-openai.js');
  const { resolverLimitesComparativo } = await cargar('reportes-comparativo/domain/limites.js');
  const { validarSalidaComparativo } = await cargar('reportes-comparativo/domain/validador-salida.js');
  const { VERSION_PROMPT_COMPARATIVO } = await cargar('reportes-comparativo/domain/prompt-comparativo.js');
  const { analizarJpeg } = await cargar('inspecciones/infrastructure/analizador-jpeg.js');

  const limites = resolverLimitesComparativo(process.env);
  const comparador = new ComparadorCompatibleOpenAi(
    { baseUrl: process.env.VISION_BASE_URL.trim(), modelo: process.env.VISION_MODEL.trim(), llave: process.env.VISION_API_KEY.trim(), proveedor: url.hostname, limites },
    undefined,
    { warn: () => undefined },
  );
  const limpiar = (ruta) => {
    const analisis = analizarJpeg(readFileSync(ruta));
    if (!analisis.ok) throw new ErrorComparativa(`una foto no es un JPEG válido (${analisis.codigo})`);
    return analisis.limpio;
  };

  const evaluaciones = [];
  for (const caso of casos) {
    for (const par of caso.pares) {
      const resultado = await medirPar({
        comparar: (e) => comparador.comparar(e),
        validar: (texto) => validarSalidaComparativo(texto),
        jpegInicial: limpiar(join(caso.ruta, par.inicial)),
        jpegFinal: limpiar(join(caso.ruta, par.final)),
        versionPrompt: VERSION_PROMPT_COMPARATIVO,
      });
      evaluaciones.push(evaluarPar(par, resultado));
    }
  }
  const resumen = resumir(evaluaciones, args.precio);
  const decision = decidirVeredicto(resumen, args.umbrales);
  console.log(`\n--- Resultados (solo métricas; ninguna foto ni respuesta del modelo) · prompt ${VERSION_PROMPT_COMPARATIVO} · modelo ${process.env.VISION_MODEL.trim()} ---`);
  console.log(lineasDeInforme(resumen, decision, estadoPrivacidad(process.env)).join('\n'));
  console.log(decision.veredicto === 'apto' ? `\nSi lo das por bueno, pon en backend/.env: COMPARATIVO_PROMPT_CALIBRADO=${VERSION_PROMPT_COMPARATIVO}` : '\nNo pongas COMPARATIVO_PROMPT_CALIBRADO: revisa el prompt (sube su versión) y repite.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((e) => {
    console.error(e instanceof ErrorComparativa ? `ERROR: ${e.message}` : 'ERROR inesperado en la calibración.');
    process.exitCode = 1;
  });
}
