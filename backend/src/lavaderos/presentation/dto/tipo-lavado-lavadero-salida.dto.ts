import type { TipoLavadoEstablecimiento } from '../../domain/lavadero.entity.js';

export class TipoLavadoLavaderoSalidaDto {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;

  constructor(tipo: TipoLavadoEstablecimiento) {
    this.id = tipo.id;
    this.nombre = tipo.nombre;
    this.descripcion = tipo.descripcion;
    this.precioBase = tipo.precioBase;
    this.duracionMinutos = tipo.duracionMinutos;
    this.lavaderoId = tipo.lavaderoId;
  }

  static fromEntity(tipo: TipoLavadoEstablecimiento): TipoLavadoLavaderoSalidaDto {
    return new TipoLavadoLavaderoSalidaDto(tipo);
  }
}
