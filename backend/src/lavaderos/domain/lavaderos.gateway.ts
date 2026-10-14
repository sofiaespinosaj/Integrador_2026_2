import type { Lavadero, TipoLavadoEstablecimiento } from './lavadero.entity.js';

export abstract class LavaderosRepositorio {
  abstract listarActivos(token: string): Promise<Lavadero[]>;
  abstract obtenerPorId(id: string, token: string): Promise<Lavadero | null>;
  abstract listarTiposPorLavadero(lavaderoId: string, token: string): Promise<TipoLavadoEstablecimiento[]>;
}
