import { api, refrescarSesion } from '@/core/api/client';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';

export interface RespuestaLlegadaLavadero {
  resultado: 'cambiado' | 'idempotente';
  estado: string;
  timestamp?: string;
  fechaHoraIngreso?: string;
}

export interface RespuestaIniciarLavado {
  resultado: 'cambiado' | 'idempotente';
  estado: string;
  evidenciasRegistradas: number;
}

export interface EvidenciaItemEnvio {
  archivoPath: string;
  tipo?: 'foto' | 'video';
  nota?: string;
}

export interface EvidenciaLavadoItem {
  id: string;
  servicioId: string;
  tipo: string;
  archivoPath: string;
  urlFirmada?: string;
  nota: string | null;
  subidoPor: string | null;
  publicado: boolean;
  creadoAt?: string;
}

export interface RespuestaEvidenciaAdicional {
  resultado: 'registrado';
  evidencia: EvidenciaLavadoItem;
}

export interface RespuestaFinalizarLavado {
  resultado: 'cambiado' | 'idempotente';
  estado: string;
}

export const BUCKET_EVIDENCIAS_LAVADO = 'evidencias_lavado' as const;

export function obtenerMensajeErrorApi(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const resp = (error as { response?: { data?: { message?: string | string[] } } }).response;
    if (resp?.data?.message) {
      return Array.isArray(resp.data.message) ? resp.data.message.join(', ') : resp.data.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

// HU16: Llamada al endpoint para registrar llegada al lavadero
export async function registrarLlegadaLavadero(servicioId: string): Promise<RespuestaLlegadaLavadero> {
  const { data } = await api.post<RespuestaLlegadaLavadero>(`/servicios/${servicioId}/llegada-lavadero`);
  return data;
}

// HU16: Llamada al endpoint para iniciar lavado con evidencias fotográficas
export async function iniciarLavadoServicio(
  servicioId: string,
  evidencias: EvidenciaItemEnvio[],
): Promise<RespuestaIniciarLavado> {
  const payloadEvidencias = evidencias.map((e) => ({
    archivoPath: e.archivoPath,
    tipo: e.tipo,
    nota: e.nota,
  }));
  const { data } = await api.post<RespuestaIniciarLavado>(`/servicios/${servicioId}/iniciar-lavado`, {
    evidencias: payloadEvidencias,
  });
  return data;
}

// HU16: Registrar evidencia adicional (foto o video continuo durante lavado_en_proceso)
export async function registrarEvidenciaAdicional(
  servicioId: string,
  evidencia: EvidenciaItemEnvio,
): Promise<RespuestaEvidenciaAdicional> {
  const payload = {
    archivoPath: evidencia.archivoPath,
    tipo: evidencia.tipo,
    nota: evidencia.nota,
  };
  const { data } = await api.post<RespuestaEvidenciaAdicional>(
    `/servicios/${servicioId}/evidencia-adicional`,
    payload,
  );
  return data;
}

// HU16: Finalizar lavado con foto obligatoria de vehículo terminado (lavado_en_proceso -> lavado_terminado)
export async function finalizarLavadoServicio(
  servicioId: string,
  fotoFinal: EvidenciaItemEnvio,
): Promise<RespuestaFinalizarLavado> {
  try {
    const payload = {
      archivoPath: fotoFinal.archivoPath,
      tipo: 'foto' as const,
      nota: fotoFinal.nota,
    };
    const { data } = await api.post<RespuestaFinalizarLavado>(
      `/servicios/${servicioId}/finalizar-lavado`,
      payload,
    );
    return data;
  } catch (error: unknown) {
    const mensaje = obtenerMensajeErrorApi(error, 'Error al finalizar el lavado.');
    throw new Error(mensaje);
  }
}

// HU16: Consultar historial de evidencias registradas para el servicio
export async function consultarEvidenciasLavado(servicioId: string): Promise<EvidenciaLavadoItem[]> {
  const { data } = await api.get<EvidenciaLavadoItem[]>(`/servicios/${servicioId}/evidencias`);
  return data;
}

// HU16: Optimiza y comprime la foto para ahorrar ancho de banda y garantizar carga rápida
export async function optimizarEvidencia(localUri: string): Promise<string> {
  const manipulado = await ImageManipulator.manipulateAsync(
    localUri,
    [{ resize: { width: 1200 } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
  );
  return manipulado.uri;
}

// HU16: Captura de fotografía mediante la cámara nativa del dispositivo
export async function capturarFotoEvidencia(): Promise<string | null> {
  const permisos = await ImagePicker.requestCameraPermissionsAsync();
  if (!permisos.granted) {
    throw new Error('Se requiere permiso para usar la cámara y capturar la evidencia del vehículo.');
  }

  const resultado = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: false,
  });

  if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
    return null;
  }

  return resultado.assets[0].uri;
}

// HU16: Selección de fotografía alternativa desde galería (útil en pruebas o contingencias)
export async function seleccionarFotoEvidencia(): Promise<string | null> {
  const resultado = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: false,
  });

  if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
    return null;
  }

  return resultado.assets[0].uri;
}

// HU16: Grabación de video de evidencia (máximo 30 segundos) mediante cámara nativa
export async function capturarVideoEvidencia(): Promise<string | null> {
  const permisos = await ImagePicker.requestCameraPermissionsAsync();
  if (!permisos.granted) {
    throw new Error('Se requiere permiso para usar la cámara y grabar el video de evidencia.');
  }

  const resultado = await ImagePicker.launchCameraAsync({
    mediaTypes: ['videos'],
    videoMaxDuration: 30,
    quality: 0.8,
    allowsEditing: false,
  });

  if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
    return null;
  }

  return resultado.assets[0].uri;
}

// HU16: Selección de video alternativo desde la galería del dispositivo
export async function seleccionarVideoEvidencia(): Promise<string | null> {
  const resultado = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    quality: 0.8,
    allowsEditing: false,
  });

  if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
    return null;
  }

  return resultado.assets[0].uri;
}

// HU16: Conversión nativa segura a ArrayBuffer para evitar warning de Blob en React Native
export async function leerArchivoComoArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return decode(base64);
}

// HU16: Sube la evidencia optimizada al bucket de Supabase Storage usando ArrayBuffer (sin Response.blob())
export async function subirEvidenciaLavadero(
  servicioId: string,
  localUri: string,
  tipo: 'foto' | 'video' = 'foto',
): Promise<string> {
  const esVideo = tipo === 'video';

  // Detección dinámica y validación estricta de extensiones antes de leer el archivo
  const rutaLimpia = localUri.split('?')[0];
  const nombreFichero = rutaLimpia.split('/').pop() ?? '';
  const extensionDetectada = nombreFichero.includes('.')
    ? nombreFichero.split('.').pop()?.toLowerCase()
    : undefined;

  if (esVideo) {
    if (!extensionDetectada || !['mp4', 'mov'].includes(extensionDetectada)) {
      throw new Error('Solo se permiten videos en formato MP4 o MOV');
    }
  }

  const esMov = extensionDetectada === 'mov';
  const extension = esVideo ? (esMov ? 'mov' : 'mp4') : 'jpg';
  const contentType = esVideo
    ? (esMov ? 'video/quicktime' : 'video/mp4')
    : 'image/jpeg';

  const uriOptimizada = esVideo ? localUri : await optimizarEvidencia(localUri);

  const nombreArchivo = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const rutaEnBucket = `servicios/${servicioId}/${nombreArchivo}`;

  const arrayBuffer = await leerArchivoComoArrayBuffer(uriOptimizada);

  // La subida va como el conductor (su access token), no como anónimo: la política de Storage exige al conductor asignado.
  const subirCon = (accessToken: string) =>
    obtenerSupabaseConToken(accessToken)
      .storage.from(BUCKET_EVIDENCIAS_LAVADO)
      .upload(rutaEnBucket, arrayBuffer, { contentType, upsert: false });

  const accessToken = await tokenStorage.getAccess();
  if (!accessToken) throw new Error('Tu sesión expiró. Inicia sesión de nuevo');

  let subida = await subirCon(accessToken);
  // Token vencido: se renueva una vez y se reintenta. Un rechazo de la política (RLS) NO se reintenta.
  if (subida.error && /jwt|token|expired|exp claim/i.test(subida.error.message ?? '')) {
    const sesion = await refrescarSesion();
    subida = await subirCon(sesion.accessToken);
  }

  if (subida.error) {
    throw new Error(
      `No se pudo subir la evidencia al servidor de almacenamiento: ${subida.error.message || 'Error desconocido'}`,
    );
  }

  // Se retorna únicamente la ruta relativa en bucket (Path Saving para URLs firmadas on the fly)
  return rutaEnBucket;
}
