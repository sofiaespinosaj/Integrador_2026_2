export const TIPOS_PQRS = ['peticion', 'queja', 'reclamo', 'sugerencia'] as const;
export type TipoPqrs = (typeof TIPOS_PQRS)[number];

export const ESTADOS_PQRS = ['abierto', 'en_proceso', 'resuelto', 'cerrado'] as const;
export type EstadoPqrs = (typeof ESTADOS_PQRS)[number];

export interface Pqrs {
  id: string;
  radicado: number;
  usuario_id: string;
  servicio_id?: string | null;
  tipo: TipoPqrs;
  asunto: string;
  descripcion: string;
  estado: EstadoPqrs;
  respuesta_admin?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PqrsDetalleAdmin extends Pqrs {
  usuario?: {
    id: string;
    email?: string;
    nombre?: string;
    apellido?: string;
    telefono?: string;
    rol?: string;
  } | null;
  servicio?: {
    id: string;
    estado?: string;
    precio?: number;
    created_at?: string;
    direccion_recogida?: string;
    direccion_entrega?: string;
  } | null;
}

export interface FiltrosPqrsQuery {
  estado?: EstadoPqrs;
  tipo?: TipoPqrs;
  buscar?: string;
  page?: number;
  limit?: number;
}
