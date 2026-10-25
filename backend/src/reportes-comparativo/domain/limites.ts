import { plazoSinRespuestaVencido as plazoVencido } from '../../reportes-inicial/domain/limites.js';

// HU19 — Límites propios del comparativo, en UN solo lugar (RH19-18, design §4.4). PURO: sin base ni red.
//
// Costo: un servicio no puede gastar más de `maxLlamadasPorServicio` llamadas ni `maxTokensPorServicio` tokens en total (un par por ángulo y
// reintentos). Son topes INDEPENDIENTES de los del reporte inicial (HU15). Antes de cada llamada se comprueba con un ESTIMADO de peor caso (cada
// imagen cuesta a lo sumo `tokensPorImagen`, más el prompt y la salida máxima); lo que se suma a lo gastado es lo REAL que informa el proveedor.
// Al superar el tope no se llama más y los ángulos que faltan pasan a manual. Los valores por defecto se pueden sobreescribir con variables de
// entorno (COMPARATIVO_*, y DANOS_TIMEOUT_MS para el tiempo por llamada), validadas: un valor absurdo detiene el arranque.

export interface LimitesComparativo {
  readonly maxLlamadasPorServicio: number;
  readonly maxTokensPorServicio: number;
  readonly tokensPorImagen: number;
  readonly tokensDelPrompt: number;
  readonly tokensMaxDeSalida: number;
  // El primero y dos reintentos.
  readonly maxIntentos: number;
  // Un reclamo sin terminar caduca pasado este tiempo y puede retomarse. Debe cubrir el tiempo máximo de varias llamadas.
  readonly leaseSegundos: number;
  readonly timeoutLlamadaMs: number;
  // Análisis simultáneos por instancia (entre instancias manda el reclamo de la base).
  readonly concurrenciaMaxima: number;
  // Horas desde la confirmación del conductor tras las cuales el reporte se considera «sin respuesta» (se calcula al leer).
  readonly horasSinRespuesta: number;
}

export const LIMITES_COMPARATIVO: LimitesComparativo = Object.freeze({
  maxLlamadasPorServicio: 20,
  maxTokensPorServicio: 90_000,
  tokensPorImagen: 1024,
  tokensDelPrompt: 700,
  tokensMaxDeSalida: 1500,
  maxIntentos: 3,
  leaseSegundos: 300,
  timeoutLlamadaMs: 60_000,
  concurrenciaMaxima: 2,
  horasSinRespuesta: 24,
});

// --- Costo ---------------------------------------------------------------------------------------------------------------
// Estimado de PEOR caso de una llamada: un par (dos imágenes).
export function estimarTokensPar(limites: LimitesComparativo = LIMITES_COMPARATIVO): number {
  return 2 * limites.tokensPorImagen + limites.tokensDelPrompt + limites.tokensMaxDeSalida;
}

export interface Consumo {
  readonly llamadas: number;
  readonly tokens: number;
}

export type DecisionLlamada = { permitido: true } | { permitido: false; motivo: 'tope_excedido' };

// ¿Cabe una llamada más? Un consumo que no sea un número válido NUNCA se trata como «hay cupo».
export function puedeLlamar(consumo: Consumo, limites: LimitesComparativo = LIMITES_COMPARATIVO): DecisionLlamada {
  const valido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!valido(consumo.llamadas) || !valido(consumo.tokens)) return { permitido: false, motivo: 'tope_excedido' };
  if (consumo.llamadas + 1 > limites.maxLlamadasPorServicio) return { permitido: false, motivo: 'tope_excedido' };
  if (consumo.tokens + estimarTokensPar(limites) > limites.maxTokensPorServicio) return { permitido: false, motivo: 'tope_excedido' };
  return { permitido: true };
}

// --- «Sin respuesta» -------------------------------------------------------------------------------------------------------
// Verdadero cuando ya pasaron `horas` desde la confirmación (el borde exacto ya cuenta). Una fecha inválida nunca es «sin respuesta».
export function plazoSinRespuestaVencido(
  confirmadoAt: Date | string,
  ahora: Date,
  horas: number = LIMITES_COMPARATIVO.horasSinRespuesta,
): boolean {
  return plazoVencido(confirmadoAt, ahora, horas);
}

// --- Entorno ---------------------------------------------------------------------------------------------------------------
interface Regla {
  readonly variable: string;
  readonly campo: 'maxLlamadasPorServicio' | 'maxTokensPorServicio' | 'timeoutLlamadaMs';
  readonly minimo: number;
  readonly maximo: number;
}

// El máximo del tiempo por llamada (90 s) es el mismo de HU15 (DANOS_TIMEOUT_MS) y mantiene al reclamo de 300 s por encima de varias llamadas.
const REGLAS: readonly Regla[] = [
  { variable: 'COMPARATIVO_MAX_LLAMADAS', campo: 'maxLlamadasPorServicio', minimo: 1, maximo: 100 },
  { variable: 'COMPARATIVO_MAX_TOKENS', campo: 'maxTokensPorServicio', minimo: 1000, maximo: 1_000_000 },
  { variable: 'DANOS_TIMEOUT_MS', campo: 'timeoutLlamadaMs', minimo: 1000, maximo: 90_000 },
];

// Lee los límites del entorno. Variable vacía o ausente = valor por defecto. Un valor inválido lanza un error que NOMBRA la variable y
// nunca repite el valor recibido.
export function resolverLimitesComparativo(env: Readonly<Record<string, string | undefined>>): LimitesComparativo {
  const resultado: { -readonly [K in keyof LimitesComparativo]: LimitesComparativo[K] } = { ...LIMITES_COMPARATIVO };
  for (const regla of REGLAS) {
    const bruto = env[regla.variable]?.trim();
    if (bruto === undefined || bruto === '') continue;
    const valor = /^\d+$/.test(bruto) ? Number(bruto) : Number.NaN;
    if (!Number.isSafeInteger(valor) || valor < regla.minimo || valor > regla.maximo) {
      throw new Error(`${regla.variable} no es válida: debe ser un entero entre ${regla.minimo} y ${regla.maximo}`);
    }
    resultado[regla.campo] = valor;
  }
  return Object.freeze(resultado);
}
