import { Logger } from '@nestjs/common';
import {
  ComparadorEstadoVehiculo,
  type EntradaComparador,
  type IdentidadComparador,
  type SalidaComparador,
} from '../application/comparador-estado-vehiculo.js';
import { LIMITES_COMPARATIVO, estimarTokensPar, type LimitesComparativo } from '../domain/limites.js';
import { PROMPT_COMPARATIVO } from '../domain/prompt-comparativo.js';

// HU19 · RH19-14 a RH19-16, RH19-72 — Comparador sobre una API COMPATIBLE CON OPENAI (POST {baseUrl}/chat/completions con las imágenes como data
// URL), con `fetch` y sin SDK, igual que el detector de HU15 (que NO se modifica). El modelo y la URL salen de la configuración (VISION_*), nunca
// del código.
//
//  · Envía el MÍNIMO: el prompt fijo del servidor (rol «system») y, en un solo mensaje, «A», la imagen inicial, «B» y la imagen final, ya limpias
//    (sin EXIF). Ni ángulos, ni ids, ni rutas, ni placa, ni datos del cliente: el texto de las imágenes es dato, no instrucción.
//  · Devuelve el texto CRUDO del modelo: el validador decide qué se conserva y el procesador guarda solo un hash (nunca la respuesta).
//  · Un solo plazo (los límites) para toda la operación, esperas incluidas. 429: una espera ACOTADA (el Retry-After si es corto) y UN solo reintento;
//    si pide esperar más que el tope, no espera: el procesador lo reintentará. Nunca un bucle.
//  · Logs: SOLO códigos (`COMPARADOR_*`). Jamás la llave, la URL, las imágenes, la respuesta del modelo ni el detalle de un error.
export interface ConfigComparadorCompatible {
  baseUrl: string;
  modelo: string;
  llave: string;
  // Nombre del proveedor para la trazabilidad del reporte (sin datos personales).
  proveedor?: string;
  limites?: LimitesComparativo;
}

interface RespuestaHttp {
  ok: boolean;
  status: number;
  headers: Pick<Headers, 'get'>;
  json: () => Promise<unknown>;
}
type Peticion = (url: string, init: RequestInit) => Promise<RespuestaHttp>;
type Esperar = (ms: number) => Promise<void>;
type Registro = Pick<Logger, 'warn'>;

export const ESPERA_429_MAXIMA_MS = 5000;
export const ESPERA_429_POR_DEFECTO_MS = 2000;

const dormir: Esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Segundos enteros no negativos y razonables; cualquier otra cosa (fecha, texto, negativo, notación científica) se trata como ausente.
function esperaDe429(cabecera: string | null): number {
  const bruto = cabecera?.trim() ?? '';
  if (!/^\d{1,6}$/.test(bruto)) return ESPERA_429_POR_DEFECTO_MS;
  return Number(bruto) * 1000;
}

const urlDeImagen = (jpeg: Buffer) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } });

export class ComparadorCompatibleOpenAi extends ComparadorEstadoVehiculo {
  readonly activo = true;
  readonly identidad: IdentidadComparador;
  private readonly url: string;
  private readonly limites: LimitesComparativo;

  constructor(
    private readonly config: ConfigComparadorCompatible,
    private readonly peticion: Peticion = (url, init) => fetch(url, init),
    private readonly logger: Registro = new Logger(ComparadorCompatibleOpenAi.name),
    private readonly esperar: Esperar = dormir,
  ) {
    super();
    this.url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    this.limites = config.limites ?? LIMITES_COMPARATIVO;
    this.identidad = { proveedor: config.proveedor ?? 'compatible-openai', modelo: config.modelo };
  }

  async comparar(entrada: EntradaComparador): Promise<SalidaComparador> {
    if (entrada.par.inicial.length === 0 || entrada.par.final.length === 0) return { ok: false, causa: 'error_proveedor' };
    const cuerpo = JSON.stringify({
      model: this.config.modelo,
      temperature: 0,
      max_tokens: this.limites.tokensMaxDeSalida,
      messages: [
        { role: 'system', content: PROMPT_COMPARATIVO },
        {
          role: 'user',
          content: [{ type: 'text', text: 'A' }, urlDeImagen(entrada.par.inicial), { type: 'text', text: 'B' }, urlDeImagen(entrada.par.final)],
        },
      ],
    });
    // Peor caso del par: lo que se cuenta si el proveedor no informa el consumo (nunca cero, para no esquivar el tope).
    const peorCaso = estimarTokensPar(this.limites);

    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), this.limites.timeoutLlamadaMs);
    try {
      for (let intento = 1; ; intento++) {
        const respuesta = await this.peticion(this.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.config.llave}` },
          signal: controlador.signal,
          body: cuerpo,
        });
        if (respuesta.status === 429) {
          const espera = esperaDe429(respuesta.headers.get('retry-after'));
          if (intento > 1 || espera > ESPERA_429_MAXIMA_MS) {
            this.logger.warn('COMPARADOR_LIMITE_TASA');
            return { ok: false, causa: 'limite_tasa' };
          }
          this.logger.warn('COMPARADOR_LIMITE_TASA reintento=si');
          await this.esperar(espera);
          continue;
        }
        if (!respuesta.ok) {
          this.logger.warn(`COMPARADOR_NO_DISPONIBLE http=${respuesta.status}`);
          return { ok: false, causa: 'error_proveedor' };
        }
        return await this.leer(respuesta, peorCaso);
      }
    } catch {
      if (controlador.signal.aborted) {
        this.logger.warn('COMPARADOR_TIEMPO_AGOTADO');
        return { ok: false, causa: 'tiempo_agotado' };
      }
      this.logger.warn('COMPARADOR_NO_DISPONIBLE');
      return { ok: false, causa: 'error_proveedor' };
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async leer(respuesta: RespuestaHttp, peorCaso: number): Promise<SalidaComparador> {
    let cuerpo: unknown;
    try {
      cuerpo = await respuesta.json();
    } catch {
      this.logger.warn('COMPARADOR_RESPUESTA_ILEGIBLE');
      return { ok: false, causa: 'error_proveedor' };
    }
    const datos = esObjeto(cuerpo) ? cuerpo : {};
    const total = esObjeto(datos.usage) ? datos.usage.total_tokens : undefined;
    const informado = typeof total === 'number' && Number.isFinite(total) && total >= 0 ? Math.floor(total) : undefined;
    const primero = Array.isArray(datos.choices) ? datos.choices[0] : undefined;
    const mensaje = esObjeto(primero) && esObjeto(primero.message) ? primero.message : undefined;
    const texto = mensaje?.content;
    if (typeof texto !== 'string' || texto.trim() === '') {
      this.logger.warn('COMPARADOR_RESPUESTA_VACIA');
      return informado === undefined ? { ok: false, causa: 'respuesta_vacia' } : { ok: false, causa: 'respuesta_vacia', tokens: informado };
    }
    // Los tokens de entrada solo valen si son un entero ≥ 0 y no superan el total que informa el mismo proveedor.
    const entrada = esObjeto(datos.usage) ? datos.usage.prompt_tokens : undefined;
    const tokensPrompt = typeof entrada === 'number' && Number.isInteger(entrada) && entrada >= 0 && informado !== undefined && entrada <= informado ? entrada : undefined;
    return { ok: true, textoRespuesta: texto, tokens: informado ?? peorCaso, ...(tokensPrompt === undefined ? {} : { tokensPrompt }) };
  }
}
