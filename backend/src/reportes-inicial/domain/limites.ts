// HU15 — Límites del reporte en UN solo lugar (RH15-06, RH15-09, RH15-34, RH15-38). PURO: sin base ni red.
//
// Costo: un servicio no puede gastar más de 6 llamadas ni 40 000 tokens en total (lotes y reintentos). Antes de cada llamada se
// comprueba con un ESTIMADO de peor caso (cada foto cuesta a lo sumo 1 024 tokens, más el prompt y la salida máxima pedida); lo que se
// suma a lo gastado es lo REAL que informa el proveedor. Al superar el tope no se llama más y el reporte pasa a modo manual.
// Los valores por defecto se pueden sobreescribir con variables de entorno (DANOS_*), validadas: un valor absurdo detiene el arranque.

export interface LimitesReporte {
  readonly maxLlamadasPorServicio: number;
  readonly maxTokensPorServicio: number;
  // Rechazos del cliente antes de escalar a administración (el tercero deja `escalado_at`).
  readonly maxRondas: number;
  // Horas desde el envío tras las cuales el reporte se considera «sin respuesta» (se calcula al leer).
  readonly horasSinRespuesta: number;
  // Reclamos del análisis: el primero y dos reintentos.
  readonly maxIntentos: number;
  // Un reclamo sin terminar caduca pasado este tiempo y puede retomarse. Debe cubrir tres lotes al tiempo máximo.
  readonly leaseSegundos: number;
  readonly timeoutLlamadaMs: number;
  // Análisis simultáneos por instancia (entre instancias manda el reclamo de la base).
  readonly concurrenciaMaxima: number;
  readonly tokensPorImagen: number;
  readonly tokensDelPrompt: number;
  readonly tokensMaxDeSalida: number;
}

export const LIMITES_REPORTE: LimitesReporte = Object.freeze({
  maxLlamadasPorServicio: 6,
  maxTokensPorServicio: 40_000,
  maxRondas: 3,
  horasSinRespuesta: 24,
  maxIntentos: 3,
  leaseSegundos: 300,
  timeoutLlamadaMs: 60_000,
  concurrenciaMaxima: 2,
  tokensPorImagen: 1024,
  tokensDelPrompt: 600,
  tokensMaxDeSalida: 3000,
});

// --- Costo ---------------------------------------------------------------------------------------------------------------
// Estimado de PEOR caso de una llamada con `fotos` imágenes.
export function estimarTokensLote(fotos: number, limites: LimitesReporte = LIMITES_REPORTE): number {
  if (!Number.isInteger(fotos) || fotos < 0) throw new Error('El número de fotos no es válido');
  return fotos * limites.tokensPorImagen + limites.tokensDelPrompt + limites.tokensMaxDeSalida;
}

export interface Consumo {
  readonly llamadas: number;
  readonly tokens: number;
}

export type DecisionLlamada = { permitido: true } | { permitido: false; motivo: 'tope_excedido' };

// ¿Cabe una llamada más con `fotos` imágenes? Un consumo que no sea un número válido NUNCA se trata como «hay cupo».
export function puedeLlamar(consumo: Consumo, fotos: number, limites: LimitesReporte = LIMITES_REPORTE): DecisionLlamada {
  const valido = (n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!valido(consumo.llamadas) || !valido(consumo.tokens)) return { permitido: false, motivo: 'tope_excedido' };
  if (consumo.llamadas + 1 > limites.maxLlamadasPorServicio) return { permitido: false, motivo: 'tope_excedido' };
  if (consumo.tokens + estimarTokensLote(fotos, limites) > limites.maxTokensPorServicio) return { permitido: false, motivo: 'tope_excedido' };
  return { permitido: true };
}

// --- «Sin respuesta» -------------------------------------------------------------------------------------------------------
// Verdadero cuando ya pasaron `horas` desde el envío (el borde exacto ya cuenta). Una fecha inválida nunca es «sin respuesta».
export function plazoSinRespuestaVencido(enviadoAt: Date | string, ahora: Date, horas: number = LIMITES_REPORTE.horasSinRespuesta): boolean {
  if (typeof enviadoAt !== 'string' && !(enviadoAt instanceof Date)) return false;
  const envio = new Date(enviadoAt).getTime();
  const actual = ahora instanceof Date ? ahora.getTime() : Number.NaN;
  if (!Number.isFinite(envio) || !Number.isFinite(actual)) return false;
  return actual - envio >= horas * 3_600_000;
}

// --- Entorno ---------------------------------------------------------------------------------------------------------------
interface Regla {
  readonly variable: string;
  readonly campo: 'maxLlamadasPorServicio' | 'maxTokensPorServicio' | 'maxRondas' | 'timeoutLlamadaMs';
  readonly minimo: number;
  readonly maximo: number;
}

// El máximo del tiempo por llamada (90 s) mantiene al reclamo de 300 s por encima de tres lotes seguidos.
const REGLAS: readonly Regla[] = [
  { variable: 'DANOS_MAX_LLAMADAS', campo: 'maxLlamadasPorServicio', minimo: 1, maximo: 100 },
  { variable: 'DANOS_MAX_TOKENS', campo: 'maxTokensPorServicio', minimo: 1000, maximo: 1_000_000 },
  { variable: 'DANOS_MAX_RONDAS', campo: 'maxRondas', minimo: 1, maximo: 10 },
  { variable: 'DANOS_TIMEOUT_MS', campo: 'timeoutLlamadaMs', minimo: 1000, maximo: 90_000 },
];

// Lee los límites del entorno. Variable vacía o ausente = valor por defecto. Un valor inválido lanza un error que NOMBRA la variable y
// nunca repite el valor recibido.
export function resolverLimites(env: Readonly<Record<string, string | undefined>>): LimitesReporte {
  const resultado: { -readonly [K in keyof LimitesReporte]: LimitesReporte[K] } = { ...LIMITES_REPORTE };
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
