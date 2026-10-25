import { api } from '@/core/api/client';
import type {
  DatosBancariosRespuesta,
  RegistrarDatosBancariosPayload,
} from '../domain/datosBancarios';

export async function getMisDatosBancarios(): Promise<DatosBancariosRespuesta> {
  const { data } = await api.get<DatosBancariosRespuesta>('/datos-bancarios/mi-cuenta');
  return data;
}

export async function guardarDatosBancarios(
  payload: RegistrarDatosBancariosPayload,
): Promise<DatosBancariosRespuesta> {
  const { data } = await api.post<DatosBancariosRespuesta>('/datos-bancarios', payload);
  return data;
}

export async function subirCertificacionBancaria(
  archivo: { uri: string; name: string; type: string },
): Promise<{ success: boolean; path: string }> {
  const formData = new FormData();
  formData.append('file', {
    uri: archivo.uri,
    name: archivo.name,
    type: archivo.type,
  } as any);

  const { data } = await api.post<{ success: boolean; path: string }>(
    '/datos-bancarios/certificacion',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    },
  );
  return data;
}
