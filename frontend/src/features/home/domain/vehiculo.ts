import type { VehiculoSeleccionable } from '@/features/servicios/domain/tipos';

// Vehículo que muestra el selector: el elegido si todavía existe; si no (o si aún no se eligió), el primero de la
// lista; sin vehículos, `null`. Así una recarga que ya no trae el vehículo elegido nunca deja la pantalla con un
// vehículo fantasma.
export function resolverVehiculoSeleccionado(
  vehiculos: readonly VehiculoSeleccionable[],
  idElegido: string | null,
): VehiculoSeleccionable | null {
  return vehiculos.find((v) => v.id === idElegido) ?? vehiculos[0] ?? null;
}
