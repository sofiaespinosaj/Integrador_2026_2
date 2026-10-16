import { DetectorDanos, type EntradaDetector, type IdentidadDetector, type SalidaDetector } from '../application/detector-danos.js';

// HU15 · T09 — Detector SIMULADO (RH15-12, RH15-58): el adaptador de las pruebas y de la entrega 1. Responde con un guion escrito por código;
// no usa red, llaves ni proveedor, así que nunca cuesta dinero ni envía una foto a nadie.
//
// El guion es una respuesta, un arreglo (la n-ésima llamada toma la n-ésima respuesta; al acabarse se repite la última) o una función que
// recibe la entrada y el número de llamada (desde 0) y puede ser asíncrona. Sin guion responde «sin daños», un resultado válido.
export type RespuestaSimulada = SalidaDetector | ((entrada: EntradaDetector, llamada: number) => SalidaDetector | Promise<SalidaDetector>);

const SIN_DANOS: SalidaDetector = { ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: 1000 };

// Lo que se le pidió en cada llamada. NUNCA el contenido de las fotos: aquí no puede quedar nada de un cliente.
export interface LlamadaRegistrada {
  aliases: string[];
  angulos: string[];
  versionPrompt: string;
}

export class DetectorDanosSimulado extends DetectorDanos {
  readonly identidad: IdentidadDetector = { proveedor: 'simulado', modelo: 'simulado-v1' };
  readonly llamadas: LlamadaRegistrada[] = [];

  constructor(
    private readonly guion: RespuestaSimulada[] | RespuestaSimulada = [],
    readonly activo: boolean = true,
  ) {
    super();
  }

  async detectar(entrada: EntradaDetector): Promise<SalidaDetector> {
    const numero = this.llamadas.length;
    this.llamadas.push({
      aliases: entrada.lote.map((f) => f.alias),
      angulos: entrada.lote.map((f) => f.angulo),
      versionPrompt: entrada.versionPrompt,
    });
    const respuesta = Array.isArray(this.guion) ? (this.guion.length === 0 ? SIN_DANOS : this.guion[Math.min(numero, this.guion.length - 1)]!) : this.guion;
    return typeof respuesta === 'function' ? respuesta(entrada, numero) : respuesta;
  }
}
