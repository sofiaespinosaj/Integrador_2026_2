export type TipoPqrs = 'peticion' | 'queja' | 'reclamo' | 'sugerencia';
export type EstadoPqrs = 'abierto' | 'en_proceso' | 'resuelto' | 'cerrado';

export interface PqrsItem {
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

export interface CrearPqrsEntrada {
  tipo: TipoPqrs;
  asunto: string;
  descripcion: string;
  servicio_id?: string;
}

export interface ServicioAsociable {
  id: string;
  fecha: string;
  estado: string;
  tipoLavado?: string;
  placa?: string;
}

export const ETIQUETAS_TIPO_PQRS: Record<TipoPqrs, { titulo: string; descripcion: string; color: string }> = {
  peticion: {
    titulo: 'Petición',
    descripcion: 'Solicitud de información o documentos',
    color: '#0284c7',
  },
  queja: {
    titulo: 'Queja',
    descripcion: 'Manifestación de inconformidad sobre la conducta de alguien',
    color: '#d97706',
  },
  reclamo: {
    titulo: 'Reclamo',
    descripcion: 'Insatisfacción por la prestación del servicio de lavado',
    color: '#dc2626',
  },
  sugerencia: {
    titulo: 'Sugerencia',
    descripcion: 'Propuesta para mejorar nuestros servicios y procesos',
    color: '#16a34a',
  },
};

export const ETIQUETAS_ESTADO_PQRS: Record<EstadoPqrs, { texto: string; color: string; bg: string }> = {
  abierto: { texto: 'Radicada', color: '#1d4ed8', bg: '#dbeafe' },
  en_proceso: { texto: 'En gestión', color: '#b45309', bg: '#fef3c7' },
  resuelto: { texto: 'Respondida', color: '#15803d', bg: '#dcfce7' },
  cerrado: { texto: 'Cerrada', color: '#4b5563', bg: '#f3f4f6' },
};
