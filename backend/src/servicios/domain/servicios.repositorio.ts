import type {
  ClienteDelUsuario,
  DatosActualizacion,
  DatosNuevoServicio,
  FiltroServicios,
  ServicioDetalleGuardado,
  ServicioGuardado,
} from './servicio.js';
import type { ServicioTracking } from './servicio-tracking.js';

// El id de la solicitud ya existe (clave primaria repetida): llegó otra igual entre la búsqueda y el INSERT.
export class IdDuplicadoError extends Error {
  constructor() {
    super('El identificador de la solicitud ya existe');
  }
}

// El trigger de precio no encontró el tipo de lavado activo (se desactivó entre la comprobación y el INSERT).
export class TipoLavadoNoDisponibleError extends Error {
  constructor() {
    super('El tipo de lavado no existe o no está activo');
  }
}

// El lavadero especificado no existe o no se encuentra en estado activo.
export class LavaderoNoDisponibleError extends Error {
  constructor() {
    super('El lavadero seleccionado no está disponible');
  }
}

// Puerto de salida de la HU06: lee y escribe `servicios` con la llave de servicio (el cliente nunca
// escribe con su token). Los errores traen solo el código de la base, nunca datos de la persona.
export abstract class ServiciosRepositorio {
  abstract buscarClientePorUsuario(userId: string): Promise<ClienteDelUsuario | null>;
  abstract buscarPorId(id: string): Promise<ServicioGuardado | null>;
  abstract vehiculoEsDelCliente(vehiculoId: string, clienteId: string): Promise<boolean>;
  abstract tipoLavadoActivo(tipoLavadoId: string): Promise<boolean>;
  abstract contarActivas(clienteId: string): Promise<number>;
  lavaderoActivo?(lavaderoId: string): Promise<boolean>;
  // Lanza IdDuplicadoError o TipoLavadoNoDisponibleError; cualquier otro fallo es un Error genérico.
  abstract crear(datos: DatosNuevoServicio): Promise<ServicioGuardado>;
  // Lista del cliente: activos por hora de recogida ascendente; historial del más reciente al más antiguo.
  // Máximo TOPE_LISTA_SERVICIOS.
  abstract listarDelCliente(clienteId: string, filtro: FiltroServicios): Promise<ServicioDetalleGuardado[]>;
  // Solo si el servicio es de ese cliente: uno ajeno y uno inexistente son indistinguibles (null).
  abstract buscarDetalle(id: string, clienteId: string): Promise<ServicioDetalleGuardado | null>;
  // UPDATE atómico: solo si el servicio es del cliente, sigue en «solicitado» y su hora de recogida actual
  // es de `limiteEdicion` o posterior. null = ninguna fila cumplió (otro estado, plazo vencido o ajeno).
  // No toca precio, estado ni updated_at (lo mantiene el trigger servicios_updated_at).
  abstract actualizar(datos: DatosActualizacion): Promise<ServicioDetalleGuardado | null>;
  // HU12: Datos espaciales y de seguimiento en tiempo real del servicio
  abstract buscarTracking(id: string, clienteId: string): Promise<ServicioTracking | null>;
}
