import { api } from '@/core/api/client';
import type { CrearPqrsEntrada, PqrsItem, ServicioAsociable } from '../domain/tipos';

export const pqrsApi = {
  crear: (datos: CrearPqrsEntrada): Promise<PqrsItem> =>
    api.post<PqrsItem>('/pqrs', datos).then((r) => r.data),

  misPqrs: (): Promise<PqrsItem[]> =>
    api.get<PqrsItem[]>('/pqrs/mis-pqrs').then((r) => r.data),

  obtenerDetalle: (id: string): Promise<PqrsItem> =>
    api.get<PqrsItem>(`/pqrs/${id}`).then((r) => r.data),

  serviciosAsociables: (): Promise<ServicioAsociable[]> =>
    api.get<ServicioAsociable[]>('/pqrs/servicios-asociables').then((r) => r.data),
};
