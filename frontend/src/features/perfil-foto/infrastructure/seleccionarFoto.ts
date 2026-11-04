import {
  CameraType,
  getPendingResultAsync,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  type ImagePickerResult,
} from 'expo-image-picker';

// HU44 · T-09 — Cámara y galería para la foto de perfil (RF-02, B4–B6, B13).
//  · cámara del sistema (frontal por defecto) con recorte cuadrado; galería con el selector del sistema;
//  · `exif: false`: ni siquiera se piden los metadatos;
//  · NUNCA se lanza una excepción hacia la pantalla: el resultado dice qué pasó.
//  · permiso de cámara: se pide al tocar «Tomar foto». Si lo negaron «para siempre» (`canAskAgain` false) solo se ofrece «Abrir ajustes».
//    La galería usa el selector del sistema, que no pide permiso en los Android/iOS recientes; si el sistema lo exige y lo negaron,
//    el resultado es el mismo `permiso_denegado`.
export type OrigenFoto = 'camara' | 'galeria';

export type ResultadoSeleccion =
  | { tipo: 'foto'; uri: string; ancho: number; alto: number }
  | { tipo: 'cancelado' }
  | { tipo: 'permiso_denegado'; origen: OrigenFoto; bloqueado: boolean }
  | { tipo: 'error'; origen: OrigenFoto };

const OPCIONES_COMUNES = { mediaTypes: ['images' as const], allowsEditing: true, aspect: [1, 1] as [number, number], quality: 1, exif: false };

function aResultado(r: ImagePickerResult | null | undefined): ResultadoSeleccion {
  if (!r || r.canceled) return { tipo: 'cancelado' };
  const a = r.assets?.[0];
  if (!a || typeof a.uri !== 'string' || a.uri === '') return { tipo: 'cancelado' };
  return { tipo: 'foto', uri: a.uri, ancho: a.width, alto: a.height };
}

const pareceDePermiso = (e: unknown): boolean => e instanceof Error && /permission|permiso/i.test(e.message);

export async function tomarFoto(): Promise<ResultadoSeleccion> {
  try {
    const permiso = await requestCameraPermissionsAsync();
    if (!permiso.granted) return { tipo: 'permiso_denegado', origen: 'camara', bloqueado: permiso.canAskAgain === false };
    return aResultado(await launchCameraAsync({ ...OPCIONES_COMUNES, cameraType: CameraType.front }));
  } catch (e) {
    return pareceDePermiso(e) ? { tipo: 'permiso_denegado', origen: 'camara', bloqueado: true } : { tipo: 'error', origen: 'camara' };
  }
}

export async function elegirDeGaleria(): Promise<ResultadoSeleccion> {
  try {
    return aResultado(await launchImageLibraryAsync(OPCIONES_COMUNES));
  } catch (e) {
    return pareceDePermiso(e) ? { tipo: 'permiso_denegado', origen: 'galeria', bloqueado: true } : { tipo: 'error', origen: 'galeria' };
  }
}

// Android puede destruir la actividad mientras la cámara está abierta: al volver, el resultado queda pendiente (B13).
export async function recuperarResultadoPendiente(): Promise<ResultadoSeleccion | null> {
  try {
    const r = await getPendingResultAsync();
    if (!r || 'code' in r) return null; // sin pendiente, o un error de la cámara
    return aResultado(r);
  } catch {
    return null;
  }
}
