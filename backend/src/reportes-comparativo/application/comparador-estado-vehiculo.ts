// HU19 · RH19-14 — Puerto del comparador de estado del vehículo (D3). Aísla al proveedor de IA: el dominio y la base NO conocen el modelo; cambiar de
// modelo es cambiar el adaptador (simulado, compatible con OpenAI…). Una operación por ÁNGULO: recibe las DOS imágenes del par y devuelve el texto
// crudo del modelo. La salida es DATO NO CONFIABLE: aquí solo viaja el texto y el validador (domain/validador-salida.ts) decide qué se conserva.

// El par de un ángulo: A = inicial (antes del lavado), B = final (después). JPEG ya limpio (sin EXIF/GPS) y de lado largo ≤ 1 600 px.
export interface ParParaComparar {
  inicial: Buffer;
  final: Buffer;
}

export interface EntradaComparador {
  par: ParParaComparar;
  // Versión del prompt fijo del servidor; queda guardada en el reporte.
  versionPrompt: string;
}

export type CausaFalloComparador = 'tiempo_agotado' | 'error_proveedor' | 'limite_tasa' | 'respuesta_vacia' | 'apagado';

export type SalidaComparador =
  // `tokensPrompt`: lo que el proveedor informa como tokens de ENTRADA (texto + imágenes), si lo informa.
  | { ok: true; textoRespuesta: string; tokens: number; tokensPrompt?: number }
  | { ok: false; causa: CausaFalloComparador; tokens?: number };

// Quién es el comparador, para la trazabilidad del reporte (sin datos personales).
export interface IdentidadComparador {
  proveedor: string;
  modelo: string;
}

export abstract class ComparadorEstadoVehiculo {
  // false = apagado (sin llave, interruptores sin cumplir…): el reporte nace en modo manual y nunca se llama a nadie.
  abstract readonly activo: boolean;
  abstract readonly identidad: IdentidadComparador;
  abstract comparar(entrada: EntradaComparador): Promise<SalidaComparador>;
}
