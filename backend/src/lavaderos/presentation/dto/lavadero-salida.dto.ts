import type { EstadoLavadero, Lavadero } from '../../domain/lavadero.entity.js';

export class LavaderoSalidaDto {
  id: string;
  nombre: string;
  direccion: string | null;
  latitud: number | null;
  longitud: number | null;
  telefono: string | null;
  horarios: string | null;
  estado: EstadoLavadero;
  fotoUrl: string | null;
  visibleEnCatalogo: boolean;
  usuarioId?: string | null;
  nit?: string | null;

  constructor(lavadero: Lavadero) {
    this.id = lavadero.id;
    this.nombre = lavadero.nombre;
    this.direccion = lavadero.direccion;
    this.latitud = lavadero.latitud;
    this.longitud = lavadero.longitud;
    this.telefono = lavadero.telefono;
    this.horarios = lavadero.horarios;
    this.estado = lavadero.estado;
    this.fotoUrl = lavadero.fotoUrl;
    this.visibleEnCatalogo = lavadero.visibleEnCatalogo;
    this.usuarioId = lavadero.usuarioId ?? null;
    this.nit = lavadero.nit ?? null;
  }

  static fromEntity(lavadero: Lavadero): LavaderoSalidaDto {
    return new LavaderoSalidaDto(lavadero);
  }
}
