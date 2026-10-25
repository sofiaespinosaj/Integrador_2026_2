import {
  ComparadorEstadoVehiculo,
  type EntradaComparador,
  type IdentidadComparador,
  type SalidaComparador,
} from '../application/comparador-estado-vehiculo.js';

// HU19 · RH19-33 — Comparador SIMULADO: es el único que usan las pruebas automáticas (nunca hay red). Responde lo programado:
//  · una lista (se consume en orden; al acabarse repite la última) o una función de la entrada (para decidir por el contenido de las imágenes);
//  · `activo = false` (por defecto del módulo cuando la IA está apagada): `comparar` responde `apagado` y no registra ninguna llamada.
export type RespuestasSimuladas = ReadonlyArray<SalidaComparador> | ((entrada: EntradaComparador, numeroDeLlamada: number) => SalidaComparador);

export const SALIDA_SIN_DIFERENCIAS: SalidaComparador = { ok: true, textoRespuesta: '{"diferencias":[]}', tokens: 100 };

export class ComparadorSimulado extends ComparadorEstadoVehiculo {
  readonly identidad: IdentidadComparador = { proveedor: 'simulado', modelo: 'simulado' };
  readonly llamadas: EntradaComparador[] = [];

  constructor(
    private readonly respuestas: RespuestasSimuladas = [],
    readonly activo: boolean = true,
  ) {
    super();
  }

  async comparar(entrada: EntradaComparador): Promise<SalidaComparador> {
    if (!this.activo) return { ok: false, causa: 'apagado' };
    const numero = this.llamadas.length;
    this.llamadas.push(entrada);
    if (typeof this.respuestas === 'function') return this.respuestas(entrada, numero);
    if (this.respuestas.length === 0) return SALIDA_SIN_DIFERENCIAS;
    return this.respuestas[Math.min(numero, this.respuestas.length - 1)]!;
  }
}
