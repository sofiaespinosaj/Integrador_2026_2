import { construirSeleccion, tipoSeleccionable } from '@/features/servicios/domain/seleccion';
import type { SeleccionLavado, TipoLavado, VehiculoSeleccionable } from '@/features/servicios/domain/tipos';

export type DecisionSolicitud =
  // El tipo no tiene precio válido: la tarjeta ya tiene el botón deshabilitado, no se hace nada.
  | { tipo: 'bloqueada' }
  // No hay vehículo: se avisa y se lleva a registrar uno.
  | { tipo: 'sinVehiculo' }
  // Se guarda la selección y se sigue a la dirección de recogida, igual que «Reservar lavado».
  | { tipo: 'continuar'; seleccion: SeleccionLavado };

// Qué pasa al pulsar «Solicitar servicio» en Inicio. Misma regla que `reservar-lavado`: solo un tipo con precio
// válido y un vehículo; no hay ninguna otra pre-comprobación (el máximo de servicios activos lo valida el servidor
// al crear el servicio). El precio de la selección es informativo: la solicitud solo envía los IDs.
export function decidirSolicitud(tipo: TipoLavado, vehiculo: VehiculoSeleccionable | null): DecisionSolicitud {
  if (!tipoSeleccionable(tipo)) return { tipo: 'bloqueada' };
  if (vehiculo === null) return { tipo: 'sinVehiculo' };
  return { tipo: 'continuar', seleccion: construirSeleccion(tipo, vehiculo) };
}
