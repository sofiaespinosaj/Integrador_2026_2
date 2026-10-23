import { api } from '@/core/api/client';
import type { TomaVista, UrlFirmada } from '../domain/tipos';
import type { ExcepcionRegistrada, GuiaFotoInicial, ResultadoCierreFinal, VistaInspeccionFinal } from '../domain/tiposFinal';
import { conTraduccion, ErrorInspeccionApp, type EntradaSubida } from './inspeccionApi';

export { ErrorInspeccionApp };

// HU18 · T29 — Cliente HTTP de la inspección FINAL (servicios/:id/inspeccion-final). Mismos errores traducidos que la inicial.

const base = (servicioId: string) => `/servicios/${servicioId}/inspeccion-final`;

export const inspeccionFinalApi = {
  obtener: (servicioId: string) => conTraduccion(async () => (await api.get<VistaInspeccionFinal>(base(servicioId))).data),

  abrir: (servicioId: string) => conTraduccion(async () => (await api.post<VistaInspeccionFinal>(base(servicioId), {})).data),

  subir: (servicioId: string, entrada: EntradaSubida) =>
    conTraduccion(async () => {
      const formulario = new FormData();
      formulario.append('angulo', entrada.angulo);
      formulario.append('claveToma', entrada.claveToma);
      formulario.append('file', { uri: entrada.uri, name: 'foto.jpg', type: 'image/jpeg' } as unknown as Blob);
      const res = await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos`, formulario, {
        headers: { 'Content-Type': 'multipart/form-data' },
        transformRequest: (d) => d,
        timeout: 60_000,
      });
      // 201 = toma nueva; 200 = el reintento de una subida que ya estaba guardada.
      return { foto: res.data.foto, nueva: res.status === 201 };
    }),

  confirmar: (servicioId: string, fotoId: string, aceptoAdvertencias: boolean) =>
    conTraduccion(async () =>
      (await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos/${fotoId}/confirmar`, { aceptoAdvertencias })).data,
    ),

  descartar: (servicioId: string, fotoId: string) =>
    conTraduccion(async () => (await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos/${fotoId}/descartar`, {})).data),

  url: (servicioId: string, fotoId: string) =>
    conTraduccion(async () => (await api.get<UrlFirmada>(`${base(servicioId)}/fotos/${fotoId}/url`)).data),

  // Foto de la inspección inicial de ese ángulo, como guía junto a la cámara. `{ disponible: false }` no es un error.
  fotoInicial: (servicioId: string, angulo: string) =>
    conTraduccion(async () => (await api.get<GuiaFotoInicial>(`${base(servicioId)}/angulos/${encodeURIComponent(angulo)}/foto-inicial`)).data),

  registrarExcepcion: (servicioId: string, entrada: { angulo: string; motivo: string }) =>
    conTraduccion(async () => {
      const res = await api.post<{ excepcion: ExcepcionRegistrada }>(`${base(servicioId)}/excepciones`, { angulo: entrada.angulo, motivo: entrada.motivo });
      return { excepcion: res.data.excepcion, nueva: res.status === 201 };
    }),

  retirarExcepcion: (servicioId: string, excepcionId: string) =>
    conTraduccion(async () => (await api.post<{ retirada: true; repetida: boolean }>(`${base(servicioId)}/excepciones/${excepcionId}/retirar`, {})).data),

  cerrar: (servicioId: string) => conTraduccion(async () => (await api.post<ResultadoCierreFinal>(`${base(servicioId)}/cerrar`, {})).data),
};
