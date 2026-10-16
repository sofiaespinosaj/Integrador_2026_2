// HU15 · T32 — Tipos de lo que responde el backend en /servicios/:id/reporte-inicial y /reportes-inicial/*. Espejo de `vista-reporte.ts` y de los
// casos de uso del backend. La app NO calcula bandas, estados ni «sin respuesta»: los decide el servidor (las horas, también: la app no usa el reloj
// del teléfono). Los opcionales que el servidor no tiene se OMITEN (nunca llegan como null).

export const ESTADOS_REPORTE = ['generando', 'borrador_ia', 'borrador_manual', 'enviado_cliente', 'aceptado', 'con_discrepancia', 'reemplazado'] as const;
export type EstadoReporte = (typeof ESTADOS_REPORTE)[number];

export type BandaConfianza = 'baja' | 'media' | 'alta';
export type OrigenHallazgo = 'ia' | 'conductor' | 'cliente';
export type EstadoHallazgo = 'propuesto' | 'confirmado' | 'descartado' | 'agregado_a_mano';
export type GeneradoPor = 'ia' | 'manual';
export type MotivoManual = 'ia_apagada' | 'fallo_proveedor' | 'tiempo_agotado' | 'tope_excedido' | 'salida_invalida' | 'ajuste_discrepancia';

export const TIPOS_DANO = ['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'] as const;
export type TipoDano = (typeof TIPOS_DANO)[number];

// Cuadro APROXIMADO normalizado (0–1) dentro de la foto: un modelo de lenguaje no localiza con precisión.
export interface ZonaAproximada {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface FotoVista {
  fotoId: string;
  angulo: string;
  etiqueta: string;
}

export interface HallazgoVista {
  id: string;
  fotoId: string;
  tipo: TipoDano;
  etiquetaTipo: string;
  zona?: ZonaAproximada;
  // Solo para el conductor, y solo en hallazgos de IA. Nunca el número.
  banda?: BandaConfianza;
  textoBanda?: string;
  origen: OrigenHallazgo;
  estado: EstadoHallazgo;
  descripcion?: string;
  comentario?: string;
  noCoincide: boolean;
  comentarioCliente?: string;
}

export interface ResumenReporte {
  confirmados: number;
  descartados: number;
  agregados: number;
  propuestos: number;
  bajaConfianza: number;
}

export interface RespuestaDelCliente {
  respondidoAt: string;
  aceptado: boolean;
  conCorrecciones: boolean;
  comentario?: string;
}

export interface VistaReporte {
  disponible: true;
  id: string;
  version: number;
  estado: EstadoReporte;
  enviadoAt?: string;
  respondidoAt?: string;
  sinRespuesta: boolean;
  fotos: FotoVista[];
  hallazgos: HallazgoVista[];
  // --- solo conductor y administrador ---
  generadoPor?: GeneradoPor;
  motivoManual?: MotivoManual;
  analisisParcial?: boolean;
  ronda?: number;
  escalado?: boolean;
  resumen?: ResumenReporte;
  respuesta?: RespuestaDelCliente;
  respuestaAnterior?: { comentario: string };
}

// Al cliente, el reporte no existe hasta que se le envía; al conductor sin reporte el servidor responde 404.
export interface VistaNoDisponible {
  disponible: false;
}

export type RespuestaReporte = VistaReporte | VistaNoDisponible;

export const esVistaDisponible = (r: RespuestaReporte | null | undefined): r is VistaReporte => r?.disponible === true;

export interface AvisoDelConductor {
  servicioId: string;
  reporteId: string;
  version: number;
  estado: 'aceptado' | 'con_discrepancia';
  conCorrecciones: boolean;
  respondidoAt: string;
  escalado: boolean;
}

export interface PendienteDelCliente {
  servicioId: string;
  reporteId: string;
  version: number;
  enviadoAt: string;
  sinRespuesta: boolean;
}

export interface UrlFirmada {
  url: string;
  expiraEnSegundos: number;
}

export interface ResultadoEnvio {
  estado: EstadoReporte;
  repetida: boolean;
}

export interface ResultadoRespuesta {
  resultado: 'aceptado' | 'con_discrepancia';
  repetida: boolean;
  conCorrecciones: boolean;
}

export interface ResultadoAjuste {
  reporteId: string;
  repetida: boolean;
}

// Lo que la app manda al servidor.
export interface EntradaHallazgo {
  fotoId: string;
  tipo: TipoDano;
  zona?: ZonaAproximada;
  comentario?: string;
}

export interface CambiosAuditoria {
  estado?: 'confirmado' | 'descartado';
  comentario?: string;
}

export interface EntradaMarca {
  hallazgoId: string;
  noCoincide: boolean;
  comentario?: string;
}

export interface EntradaRespuesta {
  aceptar: boolean;
  comentario?: string;
  marcas?: EntradaMarca[];
  agregados?: EntradaHallazgo[];
}
