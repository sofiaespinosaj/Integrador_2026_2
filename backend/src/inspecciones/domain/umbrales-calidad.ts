// HU13 — UMBRALES de calidad de imagen y límites del archivo, en UN solo lugar (RF-17). Ningún otro archivo del módulo puede
// escribir estos números (lo vigila modulo-inspecciones.fuente.spec.ts).
//
// ⚠ PROVISIONALES. Calibración parcial (T62, 2026-10-15) con 30 fotos que aportó la titular: 19 de internet y 11 de celular. Con las
// 7 fotos buenas de celular (1200 px, nitidez 1511–17256, incluidos un carro beige y uno plateado) no hubo falsos avisos de nitidez.
// Ninguna foto era realmente borrosa: `nitidezMin` pasó de 60 a 150 con desenfoque SIMULADO (deja 10 veces de margen sobre la foto de
// celular menos nítida y marca desenfoque moderado). Falta confirmarlo con fotos movidas de verdad, y los demás umbrales (exposición,
// resolución) siguen sin calibrar con fotos de cámara; por eso UMBRALES_PROVISIONALES sigue en true.
export const UMBRALES_PROVISIONALES = true;

export const UMBRALES_CALIDAD = Object.freeze({
  // Nitidez: la varianza del Laplaciano depende de la resolución, por eso se mide sobre un TAMAÑO DE TRABAJO fijo (lado largo, px)
  // y por zonas: teselas cuadradas de `tesela` px; la métrica es un percentil alto de las varianzas de las teselas (no una sola
  // varianza global), para que un capó liso bien enfocado no salga «borroso». Por debajo de `nitidezMin` la toma se marca borrosa.
  tamanoTrabajo: 1024,
  tesela: 64,
  percentilNitidez: 95,
  nitidezMin: 150,
  // Exposición (sobre el gris de trabajo, 0-255): fracción de píxeles muy oscuros y muy claros que se tolera.
  luminanciaOscura: 20,
  maxOscuros: 0.4,
  luminanciaClara: 235,
  maxClaros: 0.25,
  // Resolución (lado largo de la imagen subida, px): por debajo de `ladoLargoAdvertencia` es advertencia; por debajo de
  // `ladoLargoMinimo`, falla dura.
  ladoLargoAdvertencia: 1280,
  ladoLargoMinimo: 800,
  // Orientación: según la orientación esperada del ángulo (plantilla). «apaisada» exige ancho/alto ≥ este valor; «vertical»,
  // alto/ancho ≥ este valor; «cualquiera» no se evalúa.
  ratioOrientacion: 1.1,
  // «Sin detalle»: si la mayor varianza de las teselas no llega a este valor no hay nada que enfocar (superficie lisa o tapada).
  sinDetalleMax: 1,
});

// Límites del ARCHIVO (RF-11 a RF-13): el tamaño también se fija en el interceptor de subida.
// maxMegapixeles es UN solo valor: lo usan (a) el analizador, que rechaza por la cabecera antes de decodificar, y (b) el
// decodificador (maxResolutionInMP). El tope de memoria del trabajador (LIMITES_TRABAJADOR) sale de maxMemoriaMB, que con 6 MP
// medidos (T27b: ruido 3000x2000, memoria externa pico ~100 MB, RSS ~320-360 MB) deja margen; 8 MP ya excedía los 160 MB.
export const LIMITES_ARCHIVO = Object.freeze({
  maxBytes: 5 * 1024 * 1024,
  maxMegapixeles: 6,
  maxLado: 6000,
  maxMemoriaMB: 160,
});

// Recursos de CADA trabajador de calidad (worker_threads, resourceLimits): un JPEG patológico que dispare la memoria de un trabajador
// lo mata a él y no al proceso principal. El montículo permite el límite de memoria del decodificador MÁS un margen de 96 MB para el
// código y los objetos pequeños; los búferes grandes del decodificador (typed arrays) viven fuera del montículo y los acota el propio
// decodificador con maxMemoriaMB.
export const LIMITES_TRABAJADOR = Object.freeze({
  maxOldGenerationSizeMb: LIMITES_ARCHIVO.maxMemoriaMB + 96,
  maxYoungGenerationSizeMb: 48,
  stackSizeMb: 4,
});

// Límites operativos de la inspección.
export const LIMITES_INSPECCION = Object.freeze({
  // Tomas por ángulo; se valida DENTRO de hu13_registrar_toma (p_max_intentos).
  maxIntentosPorAngulo: 8,
  // Subidas por conductor (no por IP) y por minuto (RF-55).
  subidasPorMinuto: 20,
  // Vigencia de la URL firmada de una foto (RF-35).
  vigenciaUrlSegundos: 180,
});
