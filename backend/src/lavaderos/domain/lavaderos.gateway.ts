import type {
  EstadoLavadero,
  Lavadero,
  ServicioLavaderoOperativo,
  TipoLavadoEstablecimiento,
} from './lavadero.entity.js';

export abstract class LavaderosRepositorio {
  abstract listarActivos(token: string): Promise<Lavadero[]>;
  abstract obtenerPorId(id: string, token: string): Promise<Lavadero | null>;
  abstract obtenerPropietario(id: string, token: string): Promise<{ usuarioId: string } | null>;
  abstract obtenerPorUsuario(token: string, usuarioId: string): Promise<Lavadero | null>;
  abstract listarTiposPorLavadero(
    lavaderoId: string,
    token: string,
    soloActivos?: boolean,
  ): Promise<TipoLavadoEstablecimiento[]>;
  abstract crear(token: string, datos: Omit<Lavadero, 'id' | 'createdAt'>): Promise<Lavadero>;
  abstract actualizar(
    token: string,
    id: string,
    datos: Partial<Omit<Lavadero, 'id' | 'createdAt'>>,
  ): Promise<Lavadero>;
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
  abstract actualizarTipoLavado(
    token: string,
    lavaderoId: string,
    tipoId: string,
    datos: Partial<Omit<TipoLavadoEstablecimiento, 'id' | 'lavaderoId'>>,
  ): Promise<TipoLavadoEstablecimiento>;
  abstract eliminarTipoLavado(
    token: string,
    lavaderoId: string,
    tipoId: string,
  ): Promise<void>;
  abstract listarServicios(
    token: string,
    lavaderoId: string,
    filtro: 'activos' | 'historial',
  ): Promise<ServicioLavaderoOperativo[]>;
}

