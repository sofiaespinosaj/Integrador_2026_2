import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { api } from '@/core/api/client';
import type { ResultadoOCR } from '../domain/tipos';

/** Comprime y redimensiona la imagen preservando nitidez para OCR (ancho máx. 1920px, calidad 92%). */
async function comprimirImagen(uri: string): Promise<string> {
  const resultado = await manipulateAsync(
    uri,
    [{ resize: { width: 1920 } }],
    { compress: 0.92, format: SaveFormat.JPEG },
  );
  return resultado.uri;
}

/**
 * Envía la foto de la cédula al backend NestJS (POST /ocr/process-id).
 * La imagen se comprime primero para ahorrar ancho de banda.
 */
export async function procesarCedula(uriOriginal: string): Promise<ResultadoOCR> {
  let uriAEnviar = uriOriginal;
  try {
    uriAEnviar = await comprimirImagen(uriOriginal);
  } catch {
    // Si falla la compresión por alguna limitación de plataforma, usar la uri original
    uriAEnviar = uriOriginal;
  }

  // Construir FormData con el archivo
  const formData = new FormData();
  formData.append('file', {
    uri: uriAEnviar,
    name: 'cedula.jpg',
    type: 'image/jpeg',
  } as unknown as Blob);

  const { data } = await api.post<ResultadoOCR>('/ocr/process-id', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    transformRequest: (d) => d,
    timeout: 30_000, // El OCR puede tardar hasta ~10s en el primer request
  });

  return data;
}
