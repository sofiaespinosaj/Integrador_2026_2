// Datos mínimos de un vehículo para elegirlo al pedir un lavado (HU05, RNF-02).
export interface VehiculoSeleccionable {
  id: string;
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: number | null;
  color: string | null;
}
