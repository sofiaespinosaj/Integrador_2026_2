import type { EstadoLavadero, Lavadero } from '../../domain/lavadero.entity.js';

export class LavaderoSalidaDto {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  horarios: string | null;
  estado: EstadoLavadero;

  constructor(lavadero: Lavadero) {
    this.id = lavadero.id;
    this.nombre = lavadero.nombre;
    this.direccion = lavadero.direccion;
    // Omitimos la latitud y longitud por seguridad si así lo deseamos,
    // pero como el frontend las usa para geocoding opcional podríamos dejarlas.
    // El requerimiento (filtra datos sensibles) de momento solo excluye logs internos.
    this.telefono = lavadero.telefono;
    this.horarios = lavadero.horarios;
    this.estado = lavadero.estado;
  }

  static fromEntity(lavadero: Lavadero): LavaderoSalidaDto {
    return new LavaderoSalidaDto(lavadero);
  }
}
