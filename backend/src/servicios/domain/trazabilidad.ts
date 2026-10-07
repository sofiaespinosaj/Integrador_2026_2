import { ESTADOS_SERVICIO, type EstadoServicio } from './matriz-transiciones.js';

// HU09 · Trazabilidad de un servicio. Un evento es una fila de `historial_estados`: el `id` solo sirve para desempatar
// el orden y NUNCA sale en el DTO del cliente.
export interface EventoTraza {
  id: string;
  estado: EstadoServicio;
  createdAt: string;
}

// Evento para el administrador: además, quién lo hizo y por qué. `actor` y `rol` vienen de las columnas que llena el motor;
// en filas anteriores a la HU09 (o cambios que no pasaron por el motor) pueden ser nulos.
export interface EventoTrazaAdmin extends EventoTraza {
  actor: string | null;
  rol: string | null;
  motivo: string | null;
}

// Lo que lee el repositorio: el estado vigente del servicio y su historial sin ordenar.
export interface TrazaGuardada {
  estado: EstadoServicio;
  eventos: EventoTraza[];
}

// DTO del cliente. Claves exactas (una prueba de contrato las fija): sin actor, rol, motivo, id de fila ni datos del
// conductor. La línea de tiempo de los 10 hitos la arma la app a partir de esto.
export interface TrazabilidadCliente {
  servicioId: string;
  estado: EstadoServicio;
  generadoAt: string;
  eventos: { estado: EstadoServicio; fechaHora: string }[];
}

const posicion = (estado: EstadoServicio) => ESTADOS_SERVICIO.indexOf(estado);

// Orden estable y total: por hora, luego por posición del estado en el enum y por último por id. Dos cambios en el
// mismo instante (p. ej. un salto del admin) quedan siempre en el mismo orden. No muta la lista recibida.
export function ordenarEventos<T extends EventoTraza>(eventos: readonly T[]): T[] {
  return [...eventos].sort((a, b) => {
    const porHora = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (porHora !== 0) return porHora;
    const porEstado = posicion(a.estado) - posicion(b.estado);
    if (porEstado !== 0) return porEstado;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function aTrazabilidadCliente(servicioId: string, traza: TrazaGuardada, generadoAt: Date): TrazabilidadCliente {
  return {
    servicioId,
    estado: traza.estado,
    generadoAt: generadoAt.toISOString(),
    eventos: ordenarEventos(traza.eventos).map((e) => ({
      estado: e.estado,
      fechaHora: new Date(e.createdAt).toISOString(),
    })),
  };
}

export interface TrazaAdminGuardada {
  estado: EstadoServicio;
  eventos: EventoTrazaAdmin[];
}

// DTO del administrador (HU09, RF-20): el del cliente más, por evento, `actor: {id, rol} | null` y `motivo`. Sin cédula,
// teléfono ni licencia del conductor: solo el id del actor y su rol. Una prueba de contrato fija las claves exactas.
export interface TrazabilidadAdmin {
  servicioId: string;
  estado: EstadoServicio;
  generadoAt: string;
  eventos: {
    estado: EstadoServicio;
    fechaHora: string;
    actor: { id: string; rol: string | null } | null;
    motivo: string | null;
  }[];
}

export function aTrazabilidadAdmin(servicioId: string, traza: TrazaAdminGuardada, generadoAt: Date): TrazabilidadAdmin {
  return {
    servicioId,
    estado: traza.estado,
    generadoAt: generadoAt.toISOString(),
    eventos: ordenarEventos(traza.eventos).map((e) => ({
      estado: e.estado,
      fechaHora: new Date(e.createdAt).toISOString(),
      actor: e.actor ? { id: e.actor, rol: e.rol } : null,
      motivo: e.motivo,
    })),
  };
}
