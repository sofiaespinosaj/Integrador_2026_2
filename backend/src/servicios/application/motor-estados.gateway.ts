import type { EstadoServicio, RolMotor } from '../domain/matriz-transiciones.js';

// Lo que el caso de uso le pide a la función `cambiar_estado_servicio` de la base. El actor y el rol salen del JWT
// (o son `sistema`); el cliente HTTP nunca los envía.
export interface CambioDeEstado {
  servicioId: string;
  estadoEsperado: EstadoServicio;
  estadoDestino: EstadoServicio;
  // null solo con el rol `sistema` (no tiene uuid).
  actorId: string | null;
  rol: RolMotor;
  motivo: string | null;
  // Solo en la asignación (solicitado → conductor_asignado).
  conductorId: string | null;
}

export interface ResultadoCambioDeEstado {
  // `idempotente`: el servicio ya estaba en el destino (reintento); no se guardó nada nuevo.
  resultado: 'cambiado' | 'idempotente';
  estado: EstadoServicio;
}

// Puerto del motor. La implementación (Supabase) traduce los errores de la base a excepciones HTTP en español.
export abstract class MotorEstadosGateway {
  abstract cambiar(cambio: CambioDeEstado): Promise<ResultadoCambioDeEstado>;
}
