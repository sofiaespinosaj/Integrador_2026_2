import { client } from '@/core/api/client';
import type { AsignarLavaderoRequest, LavaderoSalida } from '../domain/lavadero';

export async function getCatalogoLavaderos(): Promise<LavaderoSalida[]> {
  const { data } = await client.get<LavaderoSalida[]>('/lavaderos');
  return data;
}

export async function asignarLavadero(req: AsignarLavaderoRequest): Promise<LavaderoSalida> {
  const { data } = await client.post<LavaderoSalida>('/lavaderos/asignar', req);
  return data;
}
