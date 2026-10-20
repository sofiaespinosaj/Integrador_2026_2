import { api } from '@/core/api/client';

// HU17: Evidencias y notas del avance de lavado para el cliente
export interface EvidenciaLavadoCliente {
  id: string;
  servicioId: string;
  tipo: 'foto' | 'video';
  urlFirmada?: string;
  nota: string | null;
  creadoAt?: string;
}

export const consultarEvidenciasCliente = async (
  servicioId: string,
): Promise<EvidenciaLavadoCliente[]> => {
  const response = await api.get<EvidenciaLavadoCliente[]>(
    `/servicios/${encodeURIComponent(servicioId)}/evidencias`,
  );
  return response.data;
};
