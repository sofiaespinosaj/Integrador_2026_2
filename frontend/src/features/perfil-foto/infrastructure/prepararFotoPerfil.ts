import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { recorteCentralCuadrado } from '../domain/recorte';

// HU44 · T-09 — Prepara la foto de perfil antes de subirla (RF-04.1, RNF-07).
//  · usa la API NUEVA (contextual) de expo-image-manipulator, porque `manipulateAsync` está deprecado en el SDK 58;
//  · recorte central cuadrado si hace falta (R-13), lado máximo 800 px (nunca amplía), JPEG calidad 0,8;
//  · re-codificar NO conserva el EXIF: la ubicación y demás metadatos no salen del teléfono. El servidor además los quita y rechaza lo
//    que no sea un JPEG válido de 200 a 4096 px, así que nunca confía solo en la app;
//  · si el manipulador falla NO se manda el original: se pide volver a elegir la foto.
export const LADO_PERFIL_MAX = 800;
export const CALIDAD_JPEG_PERFIL = 0.8;
export const MENSAJE_FALLO_PREPARAR = 'No pudimos preparar la foto. Elige otra o vuelve a tomarla.';

const valida = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

export interface FotoPreparada {
  uri: string;
  ancho: number;
  alto: number;
}

export async function prepararFotoPerfil(entrada: { uri: string; ancho: number; alto: number }): Promise<FotoPreparada> {
  let contexto: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let imagen: Awaited<ReturnType<NonNullable<typeof contexto>['renderAsync']>> | undefined;
  try {
    contexto = ImageManipulator.manipulate(entrada.uri);
    const recorte = recorteCentralCuadrado(entrada.ancho, entrada.alto);
    if (recorte) contexto.crop(recorte);

    const ladoActual = recorte ? recorte.width : valida(entrada.ancho) && valida(entrada.alto) ? Math.min(entrada.ancho, entrada.alto) : 0;
    if (ladoActual > LADO_PERFIL_MAX) contexto.resize({ width: LADO_PERFIL_MAX });

    imagen = await contexto.renderAsync();
    const r = await imagen.saveAsync({ compress: CALIDAD_JPEG_PERFIL, format: SaveFormat.JPEG });
    if (typeof r?.uri !== 'string' || r.uri.length === 0) throw new Error('sin ruta');
    return { uri: r.uri, ancho: r.width, alto: r.height };
  } catch {
    throw new Error(MENSAJE_FALLO_PREPARAR);
  } finally {
    try {
      imagen?.release();
      contexto?.release();
    } catch {
      /* liberar es solo limpieza: un fallo aquí no debe tapar el resultado */
    }
  }
}
