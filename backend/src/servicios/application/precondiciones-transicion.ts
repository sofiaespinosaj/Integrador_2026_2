import type { EstadoServicio, RolMotor } from '../domain/matriz-transiciones.js';

// Gancho de la HU09 para reglas de otras HU. Una precondición se registra para UN estado destino y, si no se cumple,
// lanza una excepción HTTP con un mensaje claro (por ejemplo `ConflictException`).
//   · HU15 → destino `en_camino_lavadero` (exigirá el reporte inicial aceptado).
//   · HU22 → destino `servicio_finalizado` (exigirá pago y entrega).
// HOY NO HAY NINGUNA: mientras no existan, esas reglas no se aplican.
// LÍMITE: se comprueban en el backend ANTES de llamar a la base, así que no son atómicas con la transición. Si una HU
// futura necesita atomicidad estricta, debe mover la regla a `cambiar_estado_servicio`.
export interface ContextoTransicion {
  servicioId: string;
  origen: EstadoServicio;
  destino: EstadoServicio;
  rol: RolMotor;
  actorId: string | null;
}

export interface PrecondicionTransicion {
  readonly destino: EstadoServicio;
  verificar(contexto: ContextoTransicion): Promise<void>;
}

// Token de inyección. Los módulos de otras HU lo proveen con su lista; por defecto es una lista vacía.
export const PRECONDICIONES_TRANSICION = Symbol('PRECONDICIONES_TRANSICION');
