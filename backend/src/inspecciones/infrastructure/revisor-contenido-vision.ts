import { Logger } from '@nestjs/common';
import { RevisorContenidoImagen, type ResultadoContenido } from '../application/revisor-contenido-imagen.js';

// HU13 — Revisión de contenido con un modelo de visión del proveedor (API compatible con OpenAI: POST {baseUrl}/chat/completions con
// la imagen como data URL). La foto que se envía es la YA LIMPIA (sin EXIF ni GPS) y de lado largo máximo 1600 px. La llave solo
// existe en el backend (variable de entorno). Nunca se registra la llave, la foto ni la respuesta del modelo: solo códigos.
export interface ConfigVision {
  baseUrl: string;
  modelo: string;
  llave: string;
  // Tiempo máximo de espera; pasado ese tiempo se sigue sin la revisión.
  timeoutMs?: number;
}

const PREGUNTA =
  'Is this a photo of a car, or of a part of a car (exterior, wheel, hood, trunk, dashboard or seats)? ' +
  'Answer ONLY with JSON: {"vehicle": true} or {"vehicle": false}.';
// El modelo razona antes de contestar y esos tokens cuentan: con un tope bajo la respuesta quedaría cortada.
const MAX_TOKENS = 600;
const TIMEOUT_POR_DEFECTO_MS = 12_000;

type Peticion = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export class RevisorContenidoVision extends RevisorContenidoImagen {
  private readonly url: string;

  constructor(
    private readonly config: ConfigVision,
    private readonly peticion: Peticion = (url, init) => fetch(url, init),
    private readonly logger: Pick<Logger, 'warn'> = new Logger(RevisorContenidoVision.name),
  ) {
    super();
    this.url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }

  async revisar(jpeg: Buffer): Promise<ResultadoContenido | null> {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), this.config.timeoutMs ?? TIMEOUT_POR_DEFECTO_MS);
    try {
      const respuesta = await this.peticion(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.config.llave}` },
        signal: controlador.signal,
        body: JSON.stringify({
          model: this.config.modelo,
          temperature: 0,
          max_tokens: MAX_TOKENS,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: PREGUNTA },
                { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } },
              ],
            },
          ],
        }),
      });
      if (!respuesta.ok) {
        this.logger.warn(`VISION_NO_DISPONIBLE http=${respuesta.status}`);
        return null;
      }
      const cuerpo = (await respuesta.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
      const texto = cuerpo?.choices?.[0]?.message?.content;
      const dato = typeof texto === 'string' ? /"vehicle"\s*:\s*(true|false)/i.exec(texto) : null;
      if (!dato) {
        this.logger.warn('VISION_RESPUESTA_ILEGIBLE');
        return null;
      }
      return { esVehiculo: dato[1].toLowerCase() === 'true' };
    } catch {
      this.logger.warn('VISION_NO_DISPONIBLE');
      return null;
    } finally {
      clearTimeout(temporizador);
    }
  }
}
