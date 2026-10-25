import type { EstadoLavadero, Lavadero, TipoLavadoEstablecimiento } from './lavadero.entity.js';

export abstract class LavaderosRepositorio {
  abstract listarActivos(token: string): Promise<Lavadero[]>;
  abstract obtenerPorId(id: string, token: string): Promise<Lavadero | null>;
  abstract obtenerPropietario(id: string, token: string): Promise<{ usuarioId: string } | null>;
  abstract obtenerPorUsuario(token: string, usuarioId: string): Promise<Lavadero | null>;
  abstract listarTiposPorLavadero(lavaderoId: string, token: string): Promise<TipoLavadoEstablecimiento[]>;
  abstract crear(token: string, datos: Omit<Lavadero, 'id' | 'createdAt'>): Promise<Lavadero>;
  abstract actualizarEstado(
    token: string,
    id: string,
    estado: EstadoLavadero,
    visibleEnCatalogo: boolean,
  ): Promise<Lavadero>;
  abstract crearTipoLavado(
    token: string,
    datos: Omit<TipoLavadoEstablecimiento, 'id'>,
  ): Promise<TipoLavadoEstablecimiento>;
}

