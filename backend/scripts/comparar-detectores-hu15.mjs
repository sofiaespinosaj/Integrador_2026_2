// HU15 · T28 · RH15-76 — Guion de la PRUEBA COMPARATIVA de modelos de visión para el reporte de estado inicial (design §14). Mide, con fotos que una
// persona marcó, qué tan bien detecta y UBICA cada modelo los daños; cuántos falsos positivos da en un carro sin daños; cuántas respuestas son
// inválidas; y cuánto cuesta y tarda. NO decide por sí solo: aplica el criterio de design §14 y deja la privacidad como un requisito aparte.
//
// NO SE EJECUTA SIN TU AUTORIZACIÓN: las llamadas reales cuestan dinero y mandan fotos con placa a un proveedor.
//
// Uso (desde backend/, con el backend compilado: `npm run build` deja el detector nuevo en dist):
//   node scripts/comparar-detectores-hu15.mjs <carpeta-fuera-del-repo> --modelos=deepseek,openai,claude
//        → EN SECO (por defecto): valida las fotos y los manifiestos, y muestra el plan (casos, fotos, lotes, llamadas y costo máximo por modelo).
//          No llama a nadie.
//   node scripts/comparar-detectores-hu15.mjs <carpeta> --modelos=… --llamadas-reales --confirmo
//        → llama de verdad a los proveedores configurados y calcula las métricas.
// Opciones: --dist=<carpeta del build> (por defecto dist) · --maximo-llamadas=<n> por modelo (por defecto 60).
//
// Carpeta de entrada (FUERA del repositorio; el guion se niega a leerla si está dentro): una subcarpeta por carro con sus .jpg y un `verdad.json`:
//   { "dano": true, "fotos": [ { "archivo": "frontal.jpg", "angulo": "frontal", "danos": [ { "tipo": "rayon", "zona": [x, y, ancho, alto] } ] } ] }
//   `zona` = cuadro del daño que marcó una persona, normalizado 0–1. Un carro sin daños lleva "dano": false y todas las fotos con "danos": [].
//
// «Ubicado bien» (design.md §14): la celda del modelo contiene el CENTRO de la caja de la verdad (o, si el centro está a ≤ 0,02 de una línea de la cuadrícula, la celda vecina: «borde»). Cada carro de verdad.json puede llevar `"grupo": "ajuste" | "examen"`
// (sin él, «ajuste»): el informe separa los dos grupos y el veredicto sale del examen si lo hay. Con llamadas reales el informe trae además un desglose por foto
// (alias, toma, tipo, celda, confianza y si tiene pareja en la verdad), nunca imágenes ni texto de la respuesta del modelo.
//
// Cada modelo se configura SOLO por entorno (nunca por argumento ni en el repo), con la etiqueta en mayúsculas:
//   COMPARAR_<ETIQUETA>_BASE_URL · _MODEL · _API_KEY (si faltan, se usan VISION_BASE_URL, VISION_MODEL y VISION_API_KEY de backend/.env)
//   · _PRECIO_USD_POR_MILLON (opcional, un solo valor conservador: sin él el costo sale «n/d») · _PRIVACIDAD_VERIFICADA=si (opcional)
//
// SEGURIDAD: solo lectura. No escribe archivos ni toca la base ni Storage. La llave solo vive en el entorno y no se imprime; las fotos y las respuestas del
// modelo no se imprimen ni se guardan (solo métricas y códigos). Las fotos se limpian (sin EXIF) como en producción antes de enviarse.

import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

export const TIPOS = ['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'];
// Criterio de design §14.
export const CRITERIO = Object.freeze({ minimoDetectadosPct: 70, minimoLotesValidosPct: 95, maximoFalsosPositivosConfianzaBaja: 1 });
export const LIMITES_ENTRADA = Object.freeze({ maxCasos: 30, maxFotosPorCaso: 20, maxFotosTotal: 200, maxBytesFoto: 10 * 1024 * 1024, maxDanosPorFoto: 20 });

export class ErrorComparativa extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorComparativa';
  }
}

// ------------------------------------------------------------------------------------------------------------------------------ carpeta
// La carpeta de fotos reales NUNCA debe estar dentro del repositorio (no se versionan fotos con placas). Compara rutas ya resueltas.
export function carpetaDentroDelRepo(carpeta, raizRepo) {
  const rel = relative(resolve(raizRepo), resolve(carpeta));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function rechazarCarpetaDelRepo(carpeta, raizRepo) {
  const real = (ruta) => {
    try {
      return realpathSync(ruta);
    } catch {
      return resolve(ruta);
    }
  };
  if (carpetaDentroDelRepo(carpeta, raizRepo) || carpetaDentroDelRepo(real(carpeta), real(raizRepo))) {
    throw new ErrorComparativa('La carpeta de fotos está dentro del repositorio: no se lee. Pon las fotos FUERA del repo (nunca se versionan fotos con placas).');
  }
}

// ----------------------------------------------------------------------------------------------------------------------------- manifiesto
const NOMBRE_SEGURO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const esNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function zonaDeArreglo(z) {
  return { x: z[0], y: z[1], ancho: z[2], alto: z[3] };
}

function zonaValida(z) {
  if (!Array.isArray(z) || z.length !== 4 || !z.every(esNumero)) return false;
  const [x, y, ancho, alto] = z.map((n) => Math.round(n * 10_000));
  return x >= 0 && y >= 0 && ancho > 0 && alto > 0 && x + ancho <= 10_000 && y + alto <= 10_000;
}

// Valida el verdad.json de UN carro. Lanza ErrorComparativa nombrando qué está mal (sin repetir contenido de las fotos).
export function validarManifiesto(m, nombreCaso = 'caso') {
  const fallo = (texto) => {
    throw new ErrorComparativa(`${nombreCaso}: ${texto}`);
  };
  if (!esObjeto(m)) fallo('verdad.json no es un objeto');
  if (typeof m.dano !== 'boolean') fallo('«dano» debe ser true o false');
  if (!Array.isArray(m.fotos) || m.fotos.length === 0) fallo('«fotos» debe ser una lista con al menos una foto');
  if (m.fotos.length > LIMITES_ENTRADA.maxFotosPorCaso) fallo(`demasiadas fotos (máximo ${LIMITES_ENTRADA.maxFotosPorCaso})`);
  const vistos = new Set();
  let totalDanos = 0;
  for (const f of m.fotos) {
    if (!esObjeto(f)) fallo('una foto no es un objeto');
    if (typeof f.archivo !== 'string' || !NOMBRE_SEGURO.test(f.archivo) || !/\.jpe?g$/i.test(f.archivo)) fallo('«archivo» debe ser un nombre de .jpg sin rutas');
    if (vistos.has(f.archivo)) fallo('un archivo se repite');
    vistos.add(f.archivo);
    if (typeof f.angulo !== 'string' || f.angulo === '') fallo('«angulo» es obligatorio');
    if (!Array.isArray(f.danos) || f.danos.length > LIMITES_ENTRADA.maxDanosPorFoto) fallo('«danos» debe ser una lista corta (puede estar vacía)');
    for (const d of f.danos) {
      if (!esObjeto(d) || !TIPOS.includes(d.tipo)) fallo(`«tipo» debe ser uno de: ${TIPOS.join(', ')}`);
      if (!zonaValida(d.zona)) fallo('«zona» debe ser [x, y, ancho, alto] con números entre 0 y 1, ancho y alto > 0 y dentro de la imagen');
      totalDanos += 1;
    }
  }
  if (m.grupo !== undefined && m.grupo !== 'ajuste' && m.grupo !== 'examen') fallo('«grupo» debe ser "ajuste" o "examen" (o no ponerse: es «ajuste»)');
  if (m.dano && totalDanos === 0) fallo('«dano» es true pero ninguna foto marca un daño');
  if (!m.dano && totalDanos > 0) fallo('«dano» es false pero hay daños marcados');
  return m;
}

// El grupo del carro: «examen» solo si lo dice; sin campo, «ajuste».
export const grupoDe = (caso) => (caso?.grupo === 'examen' ? 'examen' : 'ajuste');

// ------------------------------------------------------------------------------------------------------------------------------ geometría
function interseccion(a, b) {
  const ancho = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x);
  const alto = Math.min(a.y + a.alto, b.y + b.alto) - Math.max(a.y, b.y);
  return ancho > 0 && alto > 0 ? ancho * alto : 0;
}
// Solapamiento (intersección sobre unión) entre dos zonas {x, y, ancho, alto}.
export function iou(a, b) {
  const i = interseccion(a, b);
  const union = a.ancho * a.alto + b.ancho * b.alto - i;
  return union > 0 ? i / union : 0;
}
// Fracción del daño marcado (`real`) que cae dentro de la zona del modelo.
// ¿La zona del modelo contiene el CENTRO de la caja de la verdad? Es la regla de «ubicado bien» (design.md §14): igual para una celda que para una caja. Los bordes de las
// franjas pertenecen a la celda siguiente y el 1 cuenta en la última; el épsilon absorbe el ruido de los decimales (0,3333 + 0,3334 no es exactamente 0,6667).
const dentroDelEje = (c, inicio, ancho) => {
  const fin = inicio + ancho;
  return c >= inicio - 1e-9 && (c < fin - 1e-9 || (fin >= 1 - 1e-9 && c <= 1));
};
const contienePunto = (zona, x, y) => dentroDelEje(x, zona.x, zona.ancho) && dentroDelEje(y, zona.y, zona.alto);
const centroDe = (real) => [real.x + real.ancho / 2, real.y + real.alto / 2];

export function contieneCentro(zona, real) {
  const [cx, cy] = centroDe(real);
  return contienePunto(zona, cx, cy);
}

// Regla de borde (design.md §14): si el centro del daño queda a ≤ MARGEN_BORDE de una línea de la cuadrícula (0,3333 o 0,6667), también cuenta como bien ubicada la celda
// vecina al otro lado de esa línea (en cada eje en que el centro esté cerca de una; cerca de una esquina valen las cuatro celdas que se tocan). Los bordes de la imagen
// (0 y 1) no son líneas de la cuadrícula. Devuelve «centro» (la celda del centro), «borde» (una vecina por esta regla) o null.
export const MARGEN_BORDE = 0.02;
const LINEAS = [0.3333, 0.6667];
const PASO_A_LA_OTRA_CELDA = 1e-4;

function puntosDelEje(c) {
  const puntos = [c];
  for (const linea of LINEAS) if (Math.abs(c - linea) <= MARGEN_BORDE + 1e-9) puntos.push(linea - PASO_A_LA_OTRA_CELDA, linea + PASO_A_LA_OTRA_CELDA);
  return puntos;
}

export function ubicacionDelCentro(zona, real) {
  const [cx, cy] = centroDe(real);
  if (contienePunto(zona, cx, cy)) return 'centro';
  for (const x of puntosDelEje(cx)) for (const y of puntosDelEje(cy)) if (contienePunto(zona, x, y)) return 'borde';
  return null;
}

// -------------------------------------------------------------------------------------------------------------------------------- métricas
// Evalúa UN carro. `hallazgos` son los válidos del modelo: { fotoId (el nombre del archivo), tipo, zona: {x,y,ancho,alto} | null, celda?, confianza }.
// Un daño marcado cuenta como DETECTADO si el modelo señaló, en esa foto, un hallazgo del mismo tipo (la asignación entre daños y hallazgos maximiza los bien ubicados;
// cada hallazgo se usa una vez); además está UBICADO BIEN (`localizado`) si la zona del modelo contiene el CENTRO del daño marcado o, por la regla de borde,
// la celda vecina a una línea cercana (`borde`: true cuando acierta solo por esa regla; el del centro se prefiere). Todo hallazgo en
// un carro SIN daños es un falso positivo; en un carro con daños, los hallazgos sin pareja se cuentan aparte (no son falsos positivos: pueden ser daños reales sin marcar).
// `hallazgos` de la salida: cada uno con su celda, su confianza y si tiene PAREJA en la verdad (para el desglose por foto).
// Asignación de peso máximo entre filas (daños) y columnas (hallazgos): para cada fila, la columna que le toca (o -1). Algoritmo húngaro (e-maxx), O(n²·m): sirve para
// cualquier tamaño de este problema (a lo sumo 20 daños y 10 hallazgos por foto y tipo). Si hay más filas que columnas, resuelve la traspuesta.
function asignarMaximo(pesos) {
  const n = pesos.length;
  const m = n === 0 ? 0 : pesos[0].length;
  if (n === 0 || m === 0) return new Array(n).fill(-1);
  const traspuesta = n > m;
  const costo = traspuesta ? Array.from({ length: m }, (_f, j) => Array.from({ length: n }, (_c, i) => -pesos[i][j])) : pesos.map((fila) => fila.map((x) => -x));
  const N = costo.length;
  const M = costo[0].length;
  const u = new Array(N + 1).fill(0);
  const v = new Array(M + 1).fill(0);
  const p = new Array(M + 1).fill(0);
  const via = new Array(M + 1).fill(0);
  for (let i = 1; i <= N; i++) {
    p[0] = i;
    let j0 = 0;
    const minimo = new Array(M + 1).fill(Infinity);
    const usado = new Array(M + 1).fill(false);
    do {
      usado[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= M; j++) {
        if (usado[j]) continue;
        const actual = costo[i0 - 1][j - 1] - u[i0] - v[j];
        if (actual < minimo[j]) {
          minimo[j] = actual;
          via[j] = j0;
        }
        if (minimo[j] < delta) {
          delta = minimo[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= M; j++) {
        if (usado[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minimo[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = via[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const resultado = new Array(n).fill(-1);
  for (let j = 1; j <= M; j++) {
    if (p[j] === 0) continue;
    if (traspuesta) resultado[j - 1] = p[j] - 1;
    else resultado[p[j] - 1] = j - 1;
  }
  return resultado;
}

// Pesos del emparejamiento (lexicográfico): primero emparejar (un daño detectado), luego que esté bien ubicado (centro o borde), luego que sea del centro, luego solapamiento.
const PESO_PAREJA = 1e6;
const PESO_UBICADO = 1e3;
const PESO_CENTRO = 1e2;

export function evaluarCaso({ caso, hallazgos, bandaDe }) {
  const usados = new Set();
  const porBorde = new Set();
  const danos = [];
  const reales = [];
  const entradas = [];
  for (const foto of caso.fotos) for (const real of foto.danos) entradas.push({ foto: foto.archivo, tipo: real.tipo, zonaReal: zonaDeArreglo(real.zona) });

  // EMPAREJAMIENTO por foto y tipo: la asignación entre daños y hallazgos que maximiza los bien ubicados, sin cambiar cuántos daños se detectan (siempre se empareja
  // tanto como se puede: el menor entre daños y hallazgos). Antes cada daño, en el orden de verdad.json, se quedaba con el mejor hallazgo libre y podía quitárselo a otro.
  const asignado = new Array(entradas.length).fill(null);
  const grupos = new Map();
  entradas.forEach((e, k) => {
    const clave = JSON.stringify([e.foto, e.tipo]);
    grupos.set(clave, [...(grupos.get(clave) ?? []), k]);
  });
  for (const [clave, ks] of grupos) {
    const [fotoId, tipo] = JSON.parse(clave);
    const hs = [];
    hallazgos.forEach((h, i) => {
      if (h.fotoId === fotoId && h.tipo === tipo) hs.push(i);
    });
    if (hs.length === 0) continue;
    const candidatos = ks.map((k) =>
      hs.map((i) => {
        const h = hallazgos[i];
        const solape = h.zona ? iou(h.zona, entradas[k].zonaReal) : 0;
        const ubicacion = h.zona ? ubicacionDelCentro(h.zona, entradas[k].zonaReal) : null;
        return { i, solape, rango: ubicacion === 'centro' ? 2 : ubicacion === 'borde' ? 1 : 0 };
      }),
    );
    const pesos = candidatos.map((fila) => fila.map((c) => PESO_PAREJA + (c.rango > 0 ? PESO_UBICADO : 0) + (c.rango === 2 ? PESO_CENTRO : 0) + c.solape * 10));
    asignarMaximo(pesos).forEach((columna, fila) => {
      if (columna >= 0) asignado[ks[fila]] = candidatos[fila][columna];
    });
  }
  entradas.forEach((e, k) => {
    const mejor = asignado[k];
    if (mejor) {
      usados.add(mejor.i);
      if (mejor.rango === 1) porBorde.add(mejor.i);
    }
    danos.push({ foto: e.foto, tipo: e.tipo, detectado: mejor !== null, localizado: (mejor?.rango ?? 0) > 0, borde: mejor?.rango === 1, iou: mejor && hallazgos[mejor.i].zona ? mejor.solape : null, celdaDelHallazgo: mejor ? (hallazgos[mejor.i].celda ?? null) : null });
    reales.push(e.zonaReal);
  });
  // Dato APARTE (no cambia ninguna métrica): «mismo lugar, tipo distinto». Un daño perdido por tipo (ningún hallazgo de su tipo en esa foto) que tiene un hallazgo de OTRO
  // tipo en la celda de su centro (regla de borde incluida); se prefiere el del centro al de borde.
  danos.forEach((d, i) => {
    d.mismoLugarTipoDistinto = null;
    if (d.detectado) return;
    let mejor = null;
    for (const h of hallazgos) {
      if (h.fotoId !== d.foto || h.tipo === d.tipo || !h.zona) continue;
      const ubicacion = ubicacionDelCentro(h.zona, reales[i]);
      if (ubicacion !== null && (mejor === null || (ubicacion === 'centro' && mejor.borde))) mejor = { tipo: h.tipo, borde: ubicacion === 'borde' };
    }
    d.mismoLugarTipoDistinto = mejor;
  });
  const sobrantes = hallazgos.filter((_h, i) => !usados.has(i));
  const bandaOf = bandaDe ?? (() => 'desconocida');
  const falsosPositivos = caso.dano ? [] : hallazgos.map((h) => ({ banda: bandaOf(h.confianza) }));
  const detalle = hallazgos.map((h, i) => ({ fotoId: h.fotoId, tipo: h.tipo, celda: h.celda ?? null, confianza: h.confianza, pareja: usados.has(i), borde: porBorde.has(i) }));
  return { danos, falsosPositivos, noCoincidentes: caso.dano ? sobrantes.length : 0, hallazgos: detalle };
}

// Desglose por foto (una fila por foto de la verdad): alias del lote, toma, hallazgos (tipo, celda, confianza, pareja) y los daños marcados que no se detectaron.
// `aliasDe`: archivo → alias («F1»…). Solo datos del guion y de la verdad: nunca imágenes ni texto de la respuesta del modelo.
export function desglosePorFoto({ caso, evaluacion, aliasDe }) {
  return caso.fotos.map((foto) => ({
    foto: foto.archivo,
    alias: aliasDe.get(foto.archivo) ?? '-',
    toma: foto.angulo,
    hallazgos: evaluacion.hallazgos.filter((h) => h.fotoId === foto.archivo).map((h) => ({ tipo: h.tipo, celda: h.celda, confianza: h.confianza, pareja: h.pareja, borde: h.borde })),
    perdidos: evaluacion.danos.filter((d) => d.foto === foto.archivo && !d.detectado).map((d) => d.tipo),
    mismoLugar: evaluacion.danos
      .filter((d) => d.foto === foto.archivo && !d.detectado && d.mismoLugarTipoDistinto)
      .map((d) => ({ perdido: d.tipo, tipo: d.mismoLugarTipoDistinto.tipo, borde: d.mismoLugarTipoDistinto.borde })),
  }));
}

export function lineasDeDesglose({ nombre, grupo, conDanos, filas }) {
  const lineas = [`    ${nombre} · grupo ${grupo} · ${conDanos ? 'con daños' : 'sin daños'}`];
  for (const f of filas) {
    const hallazgos = f.hallazgos.length === 0 ? 'sin hallazgos' : f.hallazgos.map((h) => `${h.tipo} ${h.celda ?? 'sin zona'} ${h.confianza.toFixed(2)} ${h.pareja ? 'con pareja' : 'sin pareja'}${h.borde ? ' (borde)' : ''}`).join(' | ');
    lineas.push(`      ${f.alias} · ${f.toma} · ${hallazgos}${f.perdidos.length > 0 ? ` · perdidos: ${f.perdidos.join(', ')}` : ''}${(f.mismoLugar ?? []).length > 0 ? ` · mismo lugar, tipo distinto: ${f.mismoLugar.map((x) => `${x.perdido} ← ${x.tipo}${x.borde ? ' (borde)' : ''}`).join(', ')}` : ''}`);
  }
  return lineas;
}

// Diagnóstico (--diagnostico): del texto crudo del modelo SOLO los tipos del enum y las zonas numéricas, para ver en qué convención devuelve las coordenadas
// (fracciones 0–1, píxeles, esquinas…). Nunca imprime texto del modelo. Incluye lo que el validador descartaría.
// Las 9 celdas de la IA (las mismas de backend/src/reportes-inicial/domain/celdas.ts; una prueba comprueba que coinciden).
export const CELDAS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
const leerCelda = (bruta) => {
  const limpia = typeof bruta === 'string' ? bruta.trim().toLowerCase().replace(/[\s_]+/g, '-') : '';
  return CELDAS.includes(limpia) ? limpia : null;
};

export function resumenDiagnostico(texto) {
  if (typeof texto !== 'string') return [];
  const a = texto.indexOf('{');
  const b = texto.lastIndexOf('}');
  if (a < 0 || b <= a) return [];
  let datos;
  try {
    datos = JSON.parse(texto.slice(a, b + 1));
  } catch {
    return [];
  }
  if (!esObjeto(datos) || !Array.isArray(datos.hallazgos)) return [];
  return datos.hallazgos.slice(0, 20).map((h) => ({
    tipo: esObjeto(h) && TIPOS.includes(h.tipo) ? h.tipo : '?',
    celda: esObjeto(h) ? leerCelda(h.celda) : null,
    zona: esObjeto(h) && Array.isArray(h.zona) && h.zona.length === 4 && h.zona.every(esNumero) ? [...h.zona] : null,
  }));
}

export function costoUsd(tokens, precioUsdPorMillon) {
  if (!esNumero(tokens) || tokens < 0 || !esNumero(precioUsdPorMillon) || precioUsdPorMillon < 0) return null;
  return (tokens / 1_000_000) * precioUsdPorMillon;
}

const porcentaje = (parte, total) => (total > 0 ? (parte / total) * 100 : null);

// Junta los resultados de un modelo. `evaluaciones`: salida de evaluarCaso por carro. `lotes`: { ok, causa?, tokens, ms } por llamada.
export function resumir({ modelo, evaluaciones, lotes, servicios, precioUsdPorMillon }) {
  const danos = evaluaciones.flatMap((e) => e.danos);
  const detectados = danos.filter((d) => d.detectado);
  const localizados = danos.filter((d) => d.localizado);
  const conZona = detectados.filter((d) => d.iou !== null);
  const falsos = evaluaciones.flatMap((e) => e.falsosPositivos);
  const cuenta = (banda) => falsos.filter((f) => f.banda === banda).length;
  const validos = lotes.filter((l) => l.ok);
  const causas = {};
  for (const l of lotes.filter((x) => !x.ok)) causas[l.causa ?? 'desconocida'] = (causas[l.causa ?? 'desconocida'] ?? 0) + 1;
  const tokens = lotes.reduce((s, l) => s + (esNumero(l.tokens) ? l.tokens : 0), 0);
  const ms = lotes.reduce((s, l) => s + (esNumero(l.ms) ? l.ms : 0), 0);
  const costoTotal = costoUsd(tokens, precioUsdPorMillon);
  return {
    modelo,
    danosTotal: danos.length,
    danosDetectados: detectados.length,
    detectadosPct: porcentaje(detectados.length, danos.length),
    localizados: localizados.length,
    ubicadosPorBorde: localizados.filter((d) => d.borde).length,
    danosPerdidos: danos.length - detectados.length,
    mismoLugarTipoDistinto: danos.filter((d) => !d.detectado && d.mismoLugarTipoDistinto).length,
    localizadosPctDeDetectados: porcentaje(localizados.length, detectados.length),
    iouPromedio: conZona.length > 0 ? conZona.reduce((s, d) => s + d.iou, 0) / conZona.length : null,
    falsosPositivosSinDanos: { total: falsos.length, baja: cuenta('baja'), media: cuenta('media'), alta: cuenta('alta') },
    noCoincidentes: evaluaciones.reduce((s, e) => s + e.noCoincidentes, 0),
    lotes: { total: lotes.length, validos: validos.length, invalidos: lotes.length - validos.length, validosPct: porcentaje(validos.length, lotes.length), causas },
    tokens,
    costoPorServicioUsd: costoTotal === null || servicios <= 0 ? null : costoTotal / servicios,
    msPorServicio: servicios > 0 ? ms / servicios : null,
  };
}

// Criterio de design §14: ≥ 70 % de daños detectados; 0 falsos positivos en los carros sin daños, o a lo sumo 1 y de confianza BAJA; y respuestas
// válidas en ≥ 95 % de los lotes. La PRIVACIDAD es un requisito aparte: sin retención y no entrenamiento verificables, el modelo no pasa a producción
// aunque gane en calidad.
export function decidir(resumen, { privacidadVerificada = false } = {}) {
  const motivos = [];
  if (resumen.detectadosPct === null || resumen.detectadosPct < CRITERIO.minimoDetectadosPct) {
    motivos.push(`detecta ${resumen.detectadosPct === null ? 'n/d' : resumen.detectadosPct.toFixed(0)} % de los daños (mínimo ${CRITERIO.minimoDetectadosPct} %)`);
  }
  const fp = resumen.falsosPositivosSinDanos;
  const fpAceptable = fp.total === 0 || (fp.total <= CRITERIO.maximoFalsosPositivosConfianzaBaja && fp.baja === fp.total);
  if (!fpAceptable) motivos.push(`${fp.total} falsos positivos en carros sin daños (${fp.baja} de confianza baja)`);
  if (resumen.lotes.validosPct === null || resumen.lotes.validosPct < CRITERIO.minimoLotesValidosPct) {
    motivos.push(`respuestas válidas en ${resumen.lotes.validosPct === null ? 'n/d' : resumen.lotes.validosPct.toFixed(0)} % de los lotes (mínimo ${CRITERIO.minimoLotesValidosPct} %)`);
  }
  const pasaCalidad = motivos.length === 0;
  const veredicto = !pasaCalidad ? 'no_apto_calidad' : privacidadVerificada ? 'apto' : 'no_apto_privacidad';
  return { pasaCalidad, pasaPrivacidad: privacidadVerificada, motivos, veredicto };
}

// Recomendación: entre los «apto», el que más daños detecta (y, a igualdad, el más barato). Si ninguno, la IA queda apagada y se opera en manual.
export function recomendar(resultados) {
  const aptos = resultados.filter((r) => r.decision.veredicto === 'apto');
  if (aptos.length === 0) return { modelo: null, texto: 'Ningún modelo cumple calidad y privacidad: la IA queda APAGADA y se opera en modo manual.' };
  aptos.sort((a, b) => (b.resumen.detectadosPct ?? 0) - (a.resumen.detectadosPct ?? 0) || (a.resumen.costoPorServicioUsd ?? Infinity) - (b.resumen.costoPorServicioUsd ?? Infinity));
  return { modelo: aptos[0].resumen.modelo, texto: `Recomendado: ${aptos[0].resumen.modelo}.` };
}

// ---------------------------------------------------------------------------------------------------------------------------- grupos e informe
// `items`: un elemento por carro { caso, evaluacion, lotes }. Devuelve el resumen de todos y el de cada grupo (null si el grupo no tiene carros).
export function resumirPorGrupo({ modelo, items, precioUsdPorMillon }) {
  const de = (lista) =>
    lista.length === 0 ? null : resumir({ modelo, evaluaciones: lista.map((i) => i.evaluacion), lotes: lista.flatMap((i) => i.lotes), servicios: lista.length, precioUsdPorMillon });
  const ajuste = items.filter((i) => grupoDe(i.caso) === 'ajuste');
  const examen = items.filter((i) => grupoDe(i.caso) === 'examen');
  return { todos: de(items), ajuste: de(ajuste), examen: de(examen), carros: { ajuste: ajuste.length, examen: examen.length } };
}

const redondear = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? 'n/d' : n.toFixed(d));
const dolares = (n) => `US$${redondear(n, 4)}`;

// El veredicto sale del grupo examen si tiene daños (un examen independiente de detección); si no (sin carros de examen o solo carros limpios), de ajuste.
export const baseDelVeredicto =(grupos) => (grupos.examen && grupos.examen.danosTotal > 0 ? grupos.examen : (grupos.ajuste ?? grupos.todos));

function lineasDeResumen(r) {
  const fp = r.falsosPositivosSinDanos;
  return [
    `    daños detectados: ${r.danosDetectados}/${r.danosTotal} (${redondear(r.detectadosPct, 0)} %) · ubicados bien: ${r.localizados} (${redondear(r.localizadosPctDeDetectados, 0)} % de los detectados, por borde: ${r.ubicadosPorBorde})`,
    `    mismo lugar, tipo distinto: ${r.mismoLugarTipoDistinto} de ${r.danosPerdidos} perdidos (dato aparte: no cambia lo anterior)`,
    `    falsos positivos en carros sin daños: ${fp.total} (baja ${fp.baja}, media ${fp.media}, alta ${fp.alta}) · hallazgos sin pareja en carros con daños: ${r.noCoincidentes}`,
    `    lotes: ${r.lotes.validos}/${r.lotes.total} válidos (${redondear(r.lotes.validosPct, 0)} %)${Object.keys(r.lotes.causas).length ? ' ' + JSON.stringify(r.lotes.causas) : ''}`,
    `    tokens: ${r.tokens} · costo por servicio ≈ ${dolares(r.costoPorServicioUsd)} · tiempo por servicio ≈ ${redondear(r.msPorServicio === null ? null : r.msPorServicio / 1000, 1)} s`,
  ];
}

// Las líneas del informe de UN modelo: el veredicto (con el grupo sobre el que se calcula) y los resultados de «ajuste» y «examen» por separado. Solo métricas.
export function informeModelo({ modelo, grupos, privacidadVerificada }) {
  const base = baseDelVeredicto(grupos);
  const d = decidir(base, { privacidadVerificada });
  const lineas = [`[${modelo}] ${d.veredicto}${d.motivos.length ? ' · ' + d.motivos.join('; ') : ''}`];
  lineas.push(grupos.examen && grupos.examen.danosTotal > 0 ? '  (veredicto calculado sobre el grupo examen)' : '  (sin examen independiente: veredicto calculado sobre ajuste)');
  for (const g of ['ajuste', 'examen']) {
    if (!grupos[g]) continue;
    lineas.push(`  Grupo ${g} · ${grupos.carros[g]} carro${grupos.carros[g] === 1 ? '' : 's'}`);
    lineas.push(...lineasDeResumen(grupos[g]));
  }
  lineas.push(`  Total de la corrida: tokens ${grupos.todos.tokens} · costo por servicio ≈ ${dolares(grupos.todos.costoPorServicioUsd)}`);
  return lineas;
}

// ----------------------------------------------------------------------------------------------------------------------------- entrada
export function leerEtiquetas(argumento) {
  const etiquetas = (argumento ?? '').split(',').map((e) => e.trim()).filter(Boolean);
  if (etiquetas.length === 0) throw new ErrorComparativa('Indica los modelos con --modelos=etiqueta1,etiqueta2 (letras y números).');
  for (const e of etiquetas) if (!/^[A-Za-z][A-Za-z0-9]{0,19}$/.test(e)) throw new ErrorComparativa('Una etiqueta de modelo solo admite letras y números (máximo 20).');
  if (new Set(etiquetas.map((e) => e.toUpperCase())).size !== etiquetas.length) throw new ErrorComparativa('Hay etiquetas de modelo repetidas.');
  return etiquetas;
}

export const variablesDe = (etiqueta) => {
  const base = `COMPARAR_${etiqueta.toUpperCase()}_`;
  return { baseUrl: `${base}BASE_URL`, modelo: `${base}MODEL`, llave: `${base}API_KEY`, precio: `${base}PRECIO_USD_POR_MILLON`, privacidad: `${base}PRIVACIDAD_VERIFICADA` };
};

// Lee la configuración de un modelo del entorno. Devuelve los NOMBRES de lo que falta (nunca valores).
// Respaldo: si no hay variable propia de la etiqueta, se usan las VISION_* de la app (la llave que ya está en backend/.env). La propia gana, campo por campo.
const RESPALDO = (v) => ({ [v.baseUrl]: 'VISION_BASE_URL', [v.modelo]: 'VISION_MODEL', [v.llave]: 'VISION_API_KEY' });

export function configuracionDe(etiqueta, env) {
  const v = variablesDe(etiqueta);
  const respaldo = RESPALDO(v);
  const t = (n) => (env[n]?.trim() ?? '') || (respaldo[n] ? (env[respaldo[n]]?.trim() ?? '') : '');
  // El precio es opcional: sin él el costo sale «n/d».
  const faltan = [v.baseUrl, v.modelo, v.llave].filter((n) => t(n) === '');
  const precio = /^\d{1,6}(\.\d{1,6})?$/.test(t(v.precio)) ? Number(t(v.precio)) : Number.NaN;
  const problemas = [];
  if (t(v.precio) !== '' && !(precio > 0)) problemas.push(`${v.precio} no es un número mayor que 0`);
  let https = true;
  try {
    const u = new URL(t(v.baseUrl));
    https = u.protocol === 'https:' && u.username === '' && u.password === '';
  } catch {
    https = t(v.baseUrl) === '';
  }
  if (!https) problemas.push(`${v.baseUrl} debe ser una URL https sin credenciales`);
  return {
    etiqueta,
    completa: faltan.length === 0 && problemas.length === 0,
    faltan,
    problemas,
    baseUrl: t(v.baseUrl),
    modelo: t(v.modelo),
    llave: t(v.llave),
    precioUsdPorMillon: precio,
    privacidadVerificada: t(v.privacidad).toLowerCase() === 'si',
  };
}

export function leerCasos(carpeta) {
  const casos = [];
  let fotosTotal = 0;
  for (const nombre of readdirSync(carpeta).sort()) {
    const ruta = join(carpeta, nombre);
    if (!statSync(ruta).isDirectory()) continue;
    if (!NOMBRE_SEGURO.test(nombre)) throw new ErrorComparativa('El nombre de una subcarpeta de carro solo admite letras, números, punto, guion y guion bajo.');
    let crudo;
    try {
      crudo = JSON.parse(readFileSync(join(ruta, 'verdad.json'), 'utf8'));
    } catch {
      throw new ErrorComparativa(`${nombre}: falta verdad.json o no es JSON`);
    }
    const manifiesto = validarManifiesto(crudo, nombre);
    for (const foto of manifiesto.fotos) {
      let tamano;
      try {
        tamano = statSync(join(ruta, foto.archivo)).size;
      } catch {
        throw new ErrorComparativa(`${nombre}: no existe una de las fotos del manifiesto`);
      }
      if (tamano > LIMITES_ENTRADA.maxBytesFoto) throw new ErrorComparativa(`${nombre}: una foto pasa de ${LIMITES_ENTRADA.maxBytesFoto / 1024 / 1024} MB`);
    }
    fotosTotal += manifiesto.fotos.length;
    casos.push({ nombre, ruta, ...manifiesto });
  }
  if (casos.length === 0) throw new ErrorComparativa('La carpeta no tiene ninguna subcarpeta de carro.');
  if (casos.length > LIMITES_ENTRADA.maxCasos) throw new ErrorComparativa(`Demasiados carros (máximo ${LIMITES_ENTRADA.maxCasos}).`);
  if (fotosTotal > LIMITES_ENTRADA.maxFotosTotal) throw new ErrorComparativa(`Demasiadas fotos (máximo ${LIMITES_ENTRADA.maxFotosTotal}).`);
  return casos;
}

// =============================================================================================================================== principal
function leerArgumentos(argv) {
  const conocidos = ['--modelos', '--dist', '--maximo-llamadas', '--lote', '--tamano-lote'];
  const banderas = ['--llamadas-reales', '--confirmo', '--diagnostico'];
  const opciones = {};
  let carpeta = null;
  for (const a of argv) {
    if (banderas.includes(a)) opciones[a] = true;
    else if (a.startsWith('--') && conocidos.includes(a.split('=')[0]) && a.includes('=')) opciones[a.split('=')[0]] = a.slice(a.indexOf('=') + 1);
    else if (!a.startsWith('--') && carpeta === null) carpeta = a;
    else throw new ErrorComparativa('Argumento no permitido. Uso: <carpeta> --modelos=a,b [--llamadas-reales --confirmo] [--dist=dist] [--maximo-llamadas=60]. Las llaves y URLs van SOLO por entorno.');
  }
  if (carpeta === null) throw new ErrorComparativa('Falta la carpeta de fotos (fuera del repositorio).');
  const reales = opciones['--llamadas-reales'] === true;
  if (reales && opciones['--confirmo'] !== true) throw new ErrorComparativa('--llamadas-reales exige --confirmo: cuestan dinero y mandan fotos con placa a un proveedor.');
  const maximo = Number(opciones['--maximo-llamadas'] ?? 60);
  if (!Number.isInteger(maximo) || maximo < 1 || maximo > 500) throw new ErrorComparativa('--maximo-llamadas debe ser un entero entre 1 y 500.');
  if (opciones['--lote'] !== undefined && opciones['--tamano-lote'] !== undefined) throw new ErrorComparativa('--lote y --tamano-lote son lo mismo: usa solo uno.');
  const lote = Number(opciones['--tamano-lote'] ?? opciones['--lote'] ?? 5);
  if (!Number.isInteger(lote) || lote < 1 || lote > 5) throw new ErrorComparativa('--lote debe ser un entero entre 1 y 5.');
  return { carpeta, modelos: leerEtiquetas(opciones['--modelos']), dist: opciones['--dist'] ?? 'dist', reales, maximo, lote, diagnostico: opciones['--diagnostico'] === true };
}

async function principal() {
  const args = leerArgumentos(process.argv.slice(2));
  // Como los demás scripts: la configuración (VISION_*) sale de backend/.env, desde donde se lanza. Sin .env se usa solo el entorno del proceso.
  try {
    process.loadEnvFile('.env');
  } catch {
    // sin archivo .env: no pasa nada
  }
  const raizRepo = resolve(import.meta.dirname, '..', '..');
  rechazarCarpetaDelRepo(args.carpeta, raizRepo);
  const casos = leerCasos(args.carpeta);

  const cargar = (rel) => import(pathToFileURL(join(resolve(args.dist), rel)).href);
  const { DetectorDanosCompatibleOpenAi } = await cargar('reportes-inicial/infrastructure/detector-danos.compatible-openai.js');
  const { LIMITES_REPORTE, estimarTokensLote } = await cargar('reportes-inicial/domain/limites.js');
  const { construirLotes } = await cargar('reportes-inicial/domain/lotes.js');
  const { validarSalida } = await cargar('reportes-inicial/domain/validador-salida.js');
  const { bandaDeConfianza } = await cargar('reportes-inicial/domain/bandas-confianza.js');
  const { VERSION_PROMPT } = await cargar('reportes-inicial/domain/prompt-danos.js');
  const { analizarJpeg } = await cargar('inspecciones/infrastructure/analizador-jpeg.js');

  const configuraciones = args.modelos.map((e) => configuracionDe(e, process.env));
  const lotesPorCaso = casos.map((c) => ({ caso: c, lotes: construirLotes(c.fotos.map((f) => ({ fotoId: f.archivo, angulo: f.angulo })), args.lote) }));
  const llamadasPorModelo = lotesPorCaso.reduce((s, x) => s + x.lotes.length, 0);
  const tokensMaximos = lotesPorCaso.reduce((s, x) => s + x.lotes.reduce((t, l) => t + estimarTokensLote(l.fotos.length, LIMITES_REPORTE), 0), 0);

  console.log(`\n=== HU15 · comparativa de detectores (${args.reales ? 'LLAMADAS REALES' : 'EN SECO: no se llama a nadie'}) ===`);
  console.log(`Carros: ${casos.length} (${casos.filter((c) => c.dano).length} con daños, ${casos.filter((c) => !c.dano).length} sin daños) · fotos: ${casos.reduce((s, c) => s + c.fotos.length, 0)} · llamadas por modelo: ${llamadasPorModelo} · tokens máximos por modelo (peor caso): ${tokensMaximos}`);
  for (const c of configuraciones) {
    const maxUsd = costoUsd(tokensMaximos, c.precioUsdPorMillon);
    console.log(`- ${c.etiqueta}: ${c.completa ? 'configurado' : `INCOMPLETO (${[...c.faltan, ...c.problemas].join('; ')})`}${maxUsd === null || Number.isNaN(c.precioUsdPorMillon) ? '' : ` · costo máximo ≈ US$${maxUsd.toFixed(3)}`} · privacidad verificada: ${c.privacidadVerificada ? 'sí' : 'no'}`);
  }
  if (llamadasPorModelo > args.maximo) throw new ErrorComparativa(`El plan hace ${llamadasPorModelo} llamadas por modelo y el máximo es ${args.maximo}: súbelo con --maximo-llamadas solo si lo autorizas.`);
  if (!args.reales) {
    console.log('\nEn seco: no se llamó a ningún proveedor. Para correr de verdad: --llamadas-reales --confirmo (cuestan dinero y mandan las fotos, con la placa, a cada proveedor).');
    return;
  }
  const incompletas = configuraciones.filter((c) => !c.completa);
  if (incompletas.length > 0) throw new ErrorComparativa(`Falta configuración en el entorno: ${incompletas.map((c) => `${c.etiqueta} (${[...c.faltan, ...c.problemas].join('; ')})`).join(' · ')}`);

  // Fotos limpias (sin EXIF), como llegan al detector en producción. Se leen una vez.
  const fotos = new Map();
  for (const c of casos) {
    for (const f of c.fotos) {
      const analisis = analizarJpeg(readFileSync(join(c.ruta, f.archivo)));
      if (!analisis.ok) throw new ErrorComparativa(`${c.nombre}: una foto no es un JPEG válido (${analisis.codigo})`);
      fotos.set(`${c.nombre}/${f.archivo}`, analisis.limpio);
    }
  }

  const resultados = [];
  for (const cfg of configuraciones) {
    const silencio = { warn: () => undefined };
    const detector = new DetectorDanosCompatibleOpenAi({ baseUrl: cfg.baseUrl, modelo: cfg.modelo, llave: cfg.llave, proveedor: cfg.etiqueta, limites: LIMITES_REPORTE }, undefined, silencio);
    const items = [];
    for (const { caso, lotes } of lotesPorCaso) {
      const hallazgos = [];
      const lotesDelCaso = [];
      for (const lote of lotes) {
        const t0 = performance.now();
        const salida = await detector.detectar({
          versionPrompt: VERSION_PROMPT,
          lote: lote.fotos.map((f) => ({ alias: f.alias, angulo: f.angulo, jpeg: fotos.get(`${caso.nombre}/${f.fotoId}`) })),
        });
        const ms = performance.now() - t0;
        if (!salida.ok) {
          lotesDelCaso.push({ ok: false, causa: salida.causa, tokens: salida.tokens ?? 0, ms });
          continue;
        }
        const validado = validarSalida(salida.textoRespuesta, lote.fotos.map((f) => ({ alias: f.alias, fotoId: f.fotoId })));
        if (!validado.ok) {
          lotesDelCaso.push({ ok: false, causa: validado.fallo, tokens: salida.tokens, ms });
          continue;
        }
        lotesDelCaso.push({ ok: true, tokens: salida.tokens, ms });
        hallazgos.push(...validado.hallazgos);
        if (args.diagnostico) {
          const crudos = resumenDiagnostico(salida.textoRespuesta);
          console.log(`  [diagnóstico] ${caso.nombre}: ${crudos.length} hallazgos del modelo, ${validado.hallazgos.length} válidos, ${validado.descartados} descartados`);
          for (const c of crudos) console.log(`      tipo=${c.tipo} celda=${c.celda ?? 'sin celda válida'}${c.zona === null ? '' : ` zona-numérica-ignorada=${JSON.stringify(c.zona)}`}`);
        }
      }
      const evaluacion = evaluarCaso({ caso, hallazgos, bandaDe: bandaDeConfianza });
      const aliasDe = new Map(lotes.flatMap((l) => l.fotos.map((f) => [f.fotoId, f.alias])));
      items.push({ caso, evaluacion, lotes: lotesDelCaso, filas: desglosePorFoto({ caso, evaluacion, aliasDe }) });
    }
    const grupos = resumirPorGrupo({ modelo: cfg.etiqueta, items, precioUsdPorMillon: cfg.precioUsdPorMillon });
    resultados.push({ resumen: baseDelVeredicto(grupos), decision: decidir(baseDelVeredicto(grupos), { privacidadVerificada: cfg.privacidadVerificada }), grupos, items, privacidadVerificada: cfg.privacidadVerificada });
  }

  console.log('\n--- Resultados (solo métricas; ninguna foto ni respuesta del modelo) ---');
  for (const { resumen, grupos, items, privacidadVerificada } of resultados) {
    console.log(`\n${informeModelo({ modelo: resumen.modelo, grupos, privacidadVerificada }).join('\n')}`);
    console.log('  Desglose por foto (alias · toma · tipo celda confianza pareja):');
    for (const { caso, filas } of items) console.log(lineasDeDesglose({ nombre: caso.nombre, grupo: grupoDe(caso), conDanos: caso.dano, filas }).join('\n'));
  }
  console.log(`\n${recomendar(resultados).texto}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((e) => {
    console.error(e instanceof ErrorComparativa ? `⛔ ${e.message}` : '⛔ La comparativa terminó con un error inesperado (sin detalles para no filtrar datos).');
    process.exit(1);
  });
}
