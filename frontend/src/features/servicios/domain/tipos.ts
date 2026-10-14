export interface TipoLavado {
  id: string;
  nombre: string;
  descripcion: string | null;
  precioBase: number;
  duracionMinutos?: number;
}

// Datos mínimos de un vehículo del cliente para elegirlo (GET /servicios/vehiculos).
export interface VehiculoSeleccionable {
  id: string;
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: number | null;
  color: string | null;
}

// Resultado de la selección que recibe la HU06. Solo los IDs son la selección; `resumen` sirve
// para pintar pantallas y NO se envía al backend (el precio lo lee el backend de la base).
export interface SeleccionLavado {
  tipoLavadoId: string;
  vehiculoId: string;
  resumen: {
    tipoNombre: string;
    precioMostrado: number;
    vehiculoEtiqueta: string;
  };
}
