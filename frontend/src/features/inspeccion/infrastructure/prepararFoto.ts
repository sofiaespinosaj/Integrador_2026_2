import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

// HU13 · T42 — Prepara la foto antes de subirla (RF-15, RF-15b).
//  · La captura usa `skipProcessing: false`: según la documentación de expo-camera es lo que garantiza que la imagen llegue con los
//    píxeles en el sentido correcto (con `true` puede venir girada y solo con una etiqueta EXIF).
//  · Después se RE-CODIFICA siempre a JPEG (calidad 0,8) y, si hace falta, se reduce el lado largo a 1600 px. Re-codificar no
//    conserva el EXIF: la ubicación y demás metadatos no salen del teléfono. El servidor además los quita y rechaza una foto con
//    orientación EXIF distinta de «normal» (FOTO_GIRADA), así que nunca confía solo en la app.
//  · Si el manipulador falla NO se manda el original: se pide volver a tomar la foto.

export const LADO_LARGO_MAX = 1600;
const CALIDAD_JPEG = 0.8;

// Opciones de takePictureAsync de expo-camera. `exif: false`: ni siquiera se piden los metadatos.
export const OPCIONES_CAPTURA = { skipProcessing: false, exif: false, base64: false, quality: 0.9 } as const;

const MENSAJE_FALLO = 'No pudimos preparar la foto. Vuelve a tomarla.';

const dimensionValida = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

// Acción de tamaño: reduce por el lado largo y nunca amplía. null = no hace falta (o no se conocen las dimensiones).
export function calcularAccionResize(ancho: number, alto: number): { resize: { width: number } | { height: number } } | null {
  if (!dimensionValida(ancho) || !dimensionValida(alto)) return null;
  if (Math.max(ancho, alto) <= LADO_LARGO_MAX) return null;
  return ancho >= alto ? { resize: { width: LADO_LARGO_MAX } } : { resize: { height: LADO_LARGO_MAX } };
}

export interface FotoPreparada {
  uri: string;
  ancho: number;
  alto: number;
}

export async function prepararFoto(entrada: { uri: string; ancho: number; alto: number }): Promise<FotoPreparada> {
  const accion = calcularAccionResize(entrada.ancho, entrada.alto);
  try {
    const r = await manipulateAsync(entrada.uri, accion ? [accion] : [], { compress: CALIDAD_JPEG, format: SaveFormat.JPEG });
    if (typeof r?.uri !== 'string' || r.uri.length === 0) throw new Error('sin ruta');
    return { uri: r.uri, ancho: r.width, alto: r.height };
  } catch {
    throw new Error(MENSAJE_FALLO);
  }
}
