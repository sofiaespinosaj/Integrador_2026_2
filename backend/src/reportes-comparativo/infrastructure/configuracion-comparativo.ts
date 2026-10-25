import { Logger } from '@nestjs/common';
import type { ComparadorEstadoVehiculo } from '../application/comparador-estado-vehiculo.js';
import { iaPermitidaParaCliente, leerPoliticaIaPorCuenta, type PoliticaIaPorCuenta } from '../domain/ia-por-cuenta.js';
import { resolverLimitesComparativo, type LimitesComparativo } from '../domain/limites.js';
import { VERSION_PROMPT_COMPARATIVO } from '../domain/prompt-comparativo.js';
import { ComparadorCompatibleOpenAi } from './comparador.compatible-openai.js';
import { ComparadorSimulado } from './comparador.simulado.js';

// HU19 · RH19-30, RH19-31, RH19-31b, D1 — Qué comparador usa el backend, con qué límites y para qué cuentas, según el ENTORNO. La IA va APAGADA por
// defecto (decisión de privacidad): solo se enciende con TODO esto a la vez, sin tocar código:
//   DANOS_IA_ACTIVA=true · COMPARATIVO_IA_ACTIVA=true · VISION_BASE_URL/MODEL/API_KEY completas (https, se reutilizan las de HU13/HU15) ·
//   COMPARATIVO_PROMPT_CALIBRADO igual a la versión de prompt vigente (la deja fijada la calibración, T15–T22).
// Faltando cualquiera, el comparador es el simulado inactivo: todo reporte nace en modo manual y no se manda ninguna foto a nadie. Por cuenta,
// COMPARATIVO_IA_CLIENTES_PERMITIDOS decide a qué clientes se aplica (vacía = a ninguno; «*» = a todos). Nada de esto se escribe en el código ni en el
// repo: los valores viven solo en backend/.env. Solo se registran CÓDIGOS (nombres de variables y conteos), nunca valores ni ids.
export const VARIABLES_COMPARATIVO = [
  'DANOS_IA_ACTIVA',
  'COMPARATIVO_IA_ACTIVA',
  'COMPARATIVO_PROMPT_CALIBRADO',
  'COMPARATIVO_IA_CLIENTES_PERMITIDOS',
  'COMPARATIVO_MAX_LLAMADAS',
  'COMPARATIVO_MAX_TOKENS',
  'DANOS_TIMEOUT_MS',
  'VISION_BASE_URL',
  'VISION_MODEL',
  'VISION_API_KEY',
] as const;

export type EntornoComparativo = Readonly<Record<string, string | undefined>>;

export interface ConfiguracionComparativo {
  // 'activo' = habla con el proveedor · 'apagado' = por defecto, o configuración incompleta, inválida o sin calibrar.
  estado: 'activo' | 'apagado';
  comparador: ComparadorEstadoVehiculo;
  limites: LimitesComparativo;
  politicaPorCuenta: PoliticaIaPorCuenta;
  // ¿Se aplica la IA al servicio de este cliente? (solo la lista; el interruptor general lo da `comparador.activo`).
  iaPermitidaParaCliente(clienteId: unknown): boolean;
}

// Token de inyección del módulo: se calcula UNA vez al arrancar (así los avisos salen una sola vez).
export abstract class ConfiguracionComparativoToken {
  abstract readonly configuracion: ConfiguracionComparativo;
}

interface Dependencias {
  logger?: Pick<Logger, 'warn'>;
  peticion?: ConstructorParameters<typeof ComparadorCompatibleOpenAi>[1];
}

const texto = (env: EntornoComparativo, nombre: string): string => env[nombre]?.trim() ?? '';

function urlSegura(base: string): URL | null {
  try {
    const url = new URL(base);
    return url.protocol === 'https:' && url.username === '' && url.password === '' ? url : null;
  } catch {
    return null;
  }
}

export function crearConfiguracionComparativo(env: EntornoComparativo, dependencias: Dependencias = {}): ConfiguracionComparativo {
  const logger = dependencias.logger ?? new Logger('ConfiguracionComparativo');
  // Se validan SIEMPRE (aun apagada): un error de configuración no se esconde hasta el día que alguien enciende la IA.
  const limites = resolverLimitesComparativo(env);
  const politicaPorCuenta = leerPoliticaIaPorCuenta(env.COMPARATIVO_IA_CLIENTES_PERMITIDOS);
  if (politicaPorCuenta.invalidas > 0) logger.warn(`COMPARATIVO_IA_CLIENTES_INVALIDOS cantidad=${politicaPorCuenta.invalidas}`);

  const resultado = (comparador: ComparadorEstadoVehiculo, estado: 'activo' | 'apagado'): ConfiguracionComparativo => ({
    estado,
    comparador,
    limites,
    politicaPorCuenta,
    iaPermitidaParaCliente: (clienteId) => iaPermitidaParaCliente(politicaPorCuenta, clienteId),
  });
  const apagado = () => resultado(new ComparadorSimulado([], false), 'apagado');

  // Los dos interruptores: sin ellos la IA de HU19 simplemente está apagada (no es un error de configuración).
  if (texto(env, 'DANOS_IA_ACTIVA').toLowerCase() !== 'true') return apagado();
  if (texto(env, 'COMPARATIVO_IA_ACTIVA').toLowerCase() !== 'true') return apagado();

  const faltan = ['VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY'].filter((nombre) => texto(env, nombre) === '');
  if (faltan.length > 0) {
    logger.warn(`COMPARATIVO_IA_CONFIG_INCOMPLETA falta=${faltan.join(',')}`);
    return apagado();
  }
  const url = urlSegura(texto(env, 'VISION_BASE_URL'));
  if (!url) {
    logger.warn('COMPARATIVO_IA_CONFIG_INVALIDA variable=VISION_BASE_URL');
    return apagado();
  }
  // Sin la marca de calibración de ESTA versión del prompt no se llama a nadie (la deja puesta la tarea de calibración).
  if (texto(env, 'COMPARATIVO_PROMPT_CALIBRADO') !== VERSION_PROMPT_COMPARATIVO) {
    logger.warn('COMPARATIVO_PROMPT_SIN_CALIBRAR');
    return apagado();
  }

  const comparador = new ComparadorCompatibleOpenAi(
    { baseUrl: texto(env, 'VISION_BASE_URL'), modelo: texto(env, 'VISION_MODEL'), llave: texto(env, 'VISION_API_KEY'), proveedor: url.hostname, limites },
    dependencias.peticion,
    dependencias.logger,
  );
  return resultado(comparador, 'activo');
}
