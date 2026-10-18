// HU15 · T08 — Puerto del detector de daños (RH15-12). Aísla al proveedor de IA: el dominio y la base NO conocen el modelo; cambiar de modelo es
// cambiar el adaptador (simulado, compatible con OpenAI…). La salida del detector es DATO NO CONFIABLE: aquí solo viaja el texto crudo y el
// validador (domain/validador-salida.ts) decide qué se conserva.

// Una foto del lote. `alias` («F1», «F2»…) es lo único que ve el modelo; `jpeg` ya viene limpio (sin EXIF) y de lado largo ≤ 1600 px.
export interface FotoParaAnalizar {
  alias: string;
  angulo: string;
  jpeg: Buffer;
}

export interface EntradaDetector {
  lote: readonly FotoParaAnalizar[];
  // Versión del prompt fijo del servidor; queda guardada en el reporte.
  versionPrompt: string;
}

export type CausaFalloDetector = 'tiempo_agotado' | 'error_proveedor' | 'limite_tasa' | 'respuesta_vacia' | 'apagado';

export type SalidaDetector =
  // `tokensPrompt`: lo que el proveedor informa como tokens de ENTRADA (texto + imágenes), si lo informa; sirve para saber cuánto gasta cada imagen.
  | { ok: true; textoRespuesta: string; tokens: number; tokensPrompt?: number }
  | { ok: false; causa: CausaFalloDetector; tokens?: number };

// Quién es el detector, para la trazabilidad del reporte (sin datos personales).
export interface IdentidadDetector {
  proveedor: string;
  modelo: string;
}

export abstract class DetectorDanos {
  // false = apagado (sin llave, `DANOS_IA_ACTIVA` sin definir…): el reporte nace en modo manual y nunca se llama a nadie.
  abstract readonly activo: boolean;
  abstract readonly identidad: IdentidadDetector;
  abstract detectar(entrada: EntradaDetector): Promise<SalidaDetector>;
}
