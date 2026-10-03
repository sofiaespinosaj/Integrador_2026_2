import { manipulateAsync, SaveFormat, type Action } from 'expo-image-manipulator';
import { Image } from 'react-native';
import { api } from '@/core/api/client';
import type {
  DatosTarjetaPropiedad,
  ResultadoOCRTarjeta,
  VehiculoRegistrado,
} from '../domain/tipos';

/**
 * Optimiza y recorta la imagen capturada para maximizar la nitidez del OCR:
 * 1. Si la foto fue tomada verticalmente (formato celular), recorta la franja
 *    central donde el usuario encuadró la tarjeta horizontal, eliminando
 *    el 40% de fondo innecesario (teclados, mesas, sombras) y multiplicando
 *    la resolución efectiva de los caracteres pequeños (ej. número de motor).
 * 2. Mantiene una alta resolución (hasta 1920px de ancho) con compresión de 95%
 *    para evitar artefactos de compresión JPEG.
 */
async function optimizarImagenTarjeta(uri: string): Promise<string> {
  try {
    const { width, height } = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        Image.getSize(uri, (w, h) => resolve({ width: w, height: h }), reject);
      },
    );

    const acciones: Action[] = [];

    // Si la foto es vertical (retrato), recortar la región central donde está la tarjeta
    if (height > width * 1.2) {
      const cropY = Math.round(height * 0.18);
      const cropHeight = Math.round(height * 0.64);
      acciones.push({
        crop: {
          originX: 0,
          originY: cropY,
          width: width,
          height: cropHeight,
        },
      });
    }

    // Redimensionar solo si excede 1920px de ancho para no agrandar imágenes pequeñas
    if (width > 1920) {
      acciones.push({ resize: { width: 1920 } });
    }

    const resultado = await manipulateAsync(
      uri,
      acciones,
      { compress: 0.95, format: SaveFormat.JPEG },
    );
    return resultado.uri;
  } catch (error) {
    console.warn('Fallo optimización de imagen tarjeta, enviando original:', error);
    return uri;
  }
}

/**
 * Envía la foto de la tarjeta de propiedad al backend NestJS
 * (POST /vehiculos/ocr-tarjeta) y devuelve los datos extraídos.
 */
export async function procesarTarjeta(
  uriOriginal: string,
  lado?: 'frente' | 'reverso',
): Promise<ResultadoOCRTarjeta> {
  const uriAEnviar = await optimizarImagenTarjeta(uriOriginal);

  const formData = new FormData();
  if (lado) {
    formData.append('lado', lado);
  }
  formData.append('file', {
    uri: uriAEnviar,
    name: 'tarjeta.jpg',
    type: 'image/jpeg',
  } as unknown as Blob);

  const { data } = await api.post<ResultadoOCRTarjeta>(
    '/vehiculos/ocr-tarjeta',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      transformRequest: (d) => d,
      timeout: 35_000, // OCR puede tardar hasta ~15s en el primer request
    },
  );

  return data;
}

/**
 * Confirma y persiste el vehículo en Supabase una vez el usuario
 * acepta los datos de solo lectura extraídos por el OCR.
 */
export async function confirmarVehiculo(
  datos: DatosTarjetaPropiedad,
): Promise<{ id: string; mensaje: string }> {
  const { data } = await api.post<{ id: string; mensaje: string }>(
    '/vehiculos/confirmar',
    datos,
  );
  return data;
}

/**
 * Obtiene la lista de vehículos registrados del cliente autenticado.
 */
export async function obtenerMisVehiculos(): Promise<VehiculoRegistrado[]> {
  const { data } = await api.get<VehiculoRegistrado[]>('/vehiculos');
  return data;
}

/**
 * Actualiza un vehículo ya registrado en Supabase tras re-escanear
 * la tarjeta de propiedad oficial.
 */
export async function actualizarVehiculo(
  vehiculoId: string,
  datos: DatosTarjetaPropiedad,
): Promise<{ id: string; mensaje: string }> {
  const { data } = await api.put<{ id: string; mensaje: string }>(
    `/vehiculos/${vehiculoId}`,
    datos,
  );
  return data;
}


