import { Logger } from '@nestjs/common';
import { DetectorDanos } from '../application/detector-danos.js';
import { resolverLimites, type LimitesReporte } from '../domain/limites.js';
import { DetectorDanosCompatibleOpenAi } from './detector-danos.compatible-openai.js';
import { DetectorDanosSimulado } from './detector-danos.simulado.js';

// HU15 · T26 · RH15-10, RH15-53, RNF-04 — Qué detector usa el backend y con qué límites, según el ENTORNO. La IA va APAGADA por defecto (decisión de
// privacidad): solo se enciende con DANOS_IA_ACTIVA=true Y las tres VISION_* completas y válidas (se reutilizan las de la HU13: VISION_BASE_URL,
// VISION_MODEL y VISION_API_KEY). VISION_ACTIVA es de la HU13 y no interviene aquí. Con la IA apagada o la configuración a medias, el detector es
// el simulado inactivo: todo reporte nace en modo manual y no se manda ninguna foto a nadie. Nada de esto se escribe en el código ni en el repo:
// los valores viven solo en backend/.env. Solo se registran CÓDIGOS (los nombres de las variables que faltan, nunca sus valores).
export const VARIABLES_DANOS = [
  'DANOS_IA_ACTIVA',
  'VISION_BASE_URL',
  'VISION_MODEL',
  'VISION_API_KEY',
  'DANOS_TIMEOUT_MS',
  'DANOS_MAX_LLAMADAS',
  'DANOS_MAX_TOKENS',
  'DANOS_MAX_RONDAS',
  'DANOS_PRECIO_USD_POR_MILLON',
  'DANOS_ALERTA_MENSUAL_USD',
] as const;

export type EntornoDanos = Readonly<Record<string, string | undefined>>;

export interface ConfiguracionDanos {
  // 'activo' = habla con el proveedor · 'apagado' = por defecto, o configuración incompleta o inválida.
  estado: 'activo' | 'apagado';
  detector: DetectorDanos;
  limites: LimitesReporte;
  // Alerta mensual: sin AMBOS valores no hay alerta.
  alertaMensualUsd?: number;
  precioUsdPorMillon?: number;
}

// Token de inyección del módulo: se calcula UNA vez al arrancar (así los avisos salen una sola vez).
export abstract class ConfiguracionDanosToken {
  abstract readonly configuracion: ConfiguracionDanos;
}

interface Dependencias {
  logger?: Pick<Logger, 'warn'>;
  peticion?: ConstructorParameters<typeof DetectorDanosCompatibleOpenAi>[1];
}

const texto = (env: EntornoDanos, nombre: string): string => env[nombre]?.trim() ?? '';

// Decimal positivo y razonable (hasta 6 enteros y 6 decimales). Cualquier otra cosa detiene el arranque NOMBRANDO la variable, sin repetir el valor.
function leerPositivo(env: EntornoDanos, nombre: string): number | undefined {
  const bruto = texto(env, nombre);
  if (bruto === '') return undefined;
  const valor = /^\d{1,6}(\.\d{1,6})?$/.test(bruto) ? Number(bruto) : Number.NaN;
  if (!Number.isFinite(valor) || valor <= 0) throw new Error(`${nombre} no es válida: debe ser un número decimal mayor que 0`);
  return valor;
}

function urlSegura(base: string): URL | null {
  try {
    const url = new URL(base);
    return url.protocol === 'https:' && url.username === '' && url.password === '' ? url : null;
  } catch {
    return null;
  }
}

export function crearConfiguracionDanos(env: EntornoDanos, dependencias: Dependencias = {}): ConfiguracionDanos {
  const logger = dependencias.logger ?? new Logger('ConfiguracionDanos');
  // Se validan SIEMPRE (aun apagada): un error de configuración no se esconde hasta el día que alguien enciende la IA.
  const limites = resolverLimites(env);
  const precio = leerPositivo(env, 'DANOS_PRECIO_USD_POR_MILLON');
  const umbral = leerPositivo(env, 'DANOS_ALERTA_MENSUAL_USD');
  let alerta: Pick<ConfiguracionDanos, 'alertaMensualUsd' | 'precioUsdPorMillon'> = {};
  if (precio !== undefined && umbral !== undefined) alerta = { alertaMensualUsd: umbral, precioUsdPorMillon: precio };
  else if (precio !== undefined || umbral !== undefined) {
    logger.warn(`DANOS_ALERTA_MENSUAL_INCOMPLETA falta=${precio === undefined ? 'DANOS_PRECIO_USD_POR_MILLON' : 'DANOS_ALERTA_MENSUAL_USD'}`);
  }

  const apagado = (): ConfiguracionDanos => ({ estado: 'apagado', detector: new DetectorDanosSimulado([], false), limites, ...alerta });

  if (texto(env, 'DANOS_IA_ACTIVA').toLowerCase() !== 'true') return apagado();

  const faltan = ['VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY'].filter((nombre) => texto(env, nombre) === '');
  if (faltan.length > 0) {
    logger.warn(`DANOS_IA_CONFIG_INCOMPLETA falta=${faltan.join(',')}`);
    return apagado();
  }
  const url = urlSegura(texto(env, 'VISION_BASE_URL'));
  if (!url) {
    logger.warn('DANOS_IA_CONFIG_INVALIDA variable=VISION_BASE_URL');
    return apagado();
  }

  const detector = new DetectorDanosCompatibleOpenAi(
    { baseUrl: texto(env, 'VISION_BASE_URL'), modelo: texto(env, 'VISION_MODEL'), llave: texto(env, 'VISION_API_KEY'), proveedor: url.hostname, limites },
    dependencias.peticion,
    dependencias.logger as never,
  );
  return { estado: 'activo', detector, limites, ...alerta };
}
