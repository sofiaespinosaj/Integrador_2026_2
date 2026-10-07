import type { TrazaAdminGuardada, TrazaGuardada } from '../domain/trazabilidad.js';

// Puerto de salida de la trazabilidad (HU09): lee `servicios` y `historial_estados` con la llave de servicio.
export abstract class TrazabilidadRepositorio {
  // Solo si el servicio es de ese cliente: uno ajeno y uno inexistente son indistinguibles (null).
  abstract leerDelCliente(servicioId: string, clienteId: string): Promise<TrazaGuardada | null>;
  // Cualquier servicio; null si no existe. Con actor, rol y motivo de cada cambio.
  abstract leerParaAdmin(servicioId: string): Promise<TrazaAdminGuardada | null>;
}
