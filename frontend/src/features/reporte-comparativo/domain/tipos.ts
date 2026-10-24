// HU19 · T37 — Tipos de lo que responde el backend en /servicios/:id/reporte-comparativo. Espejo de `vista-reporte.ts` del backend (vista del CONDUCTOR). La app NO
// calcula porcentajes, categorías ni «sin respuesta»: los decide el servidor (las horas también: la app no usa el reloj del teléfono). Los opcionales que el
// servidor no tiene se OMITEN (nunca llegan como null). El número de la confianza no llega nunca: solo la banda.

export const ESTADOS_COMPARATIVO = ['generando', 'borrador_ia', 'borrador_manual', 'confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin'] as const;
export type EstadoComparativo = (typeof ESTADOS_COMPARATIVO)[number];

export const TIPOS_DANO = ['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'] as const;
export type TipoDano = (typeof TIPOS_DANO)[number];

export type ResultadoAngulo = 'comparable' | 'no_comparable' | 'sin_base_inicial';
export type MarcaAngulo = 'pendiente' | 'igual' | 'con_diferencias';
export type EstadoDiferencia = 'propuesta' | 'confirmada' | 'corregida' | 'descartada' | 'agregada_a_mano';
export type Categoria = 'preexistente' | 'alteracion_pintura' | 'dano_nuevo';
export type BandaConfianza = 'baja' | 'media' | 'alta';
export type Modo = 'ia' | 'manual';
export type MotivoManual = 'ia_apagada' | 'fallo_proveedor' | 'tiempo_agotado' | 'tope_excedido' | 'salida_invalida';

export interface VistaDiferenciaComparativa {
  id: string;
  origen: 'ia' | 'conductor';
  tipo?: TipoDano;
  tipoEtiqueta?: string;
  estado: EstadoDiferencia;
  categoria?: Categoria;
  categoriaEtiqueta?: string;
  descripcion?: string;
  banda?: BandaConfianza;
  textoBanda?: string;
  // Hallazgo del reporte inicial al que el conductor enlazó la diferencia (preexistente).
  hallazgoInicialId?: string;
  comentario?: string;
}

export interface PreexistenteSugerido {
  hallazgoId: string;
  tipo: TipoDano;
  tipoEtiqueta: string;
  noCoincide: boolean;
}

export interface VistaAnguloComparativo {
  angulo: string;
  etiqueta: string;
  resultado: ResultadoAngulo;
  textoExcepcion?: string;
  // Solo en los ángulos comparables, y solo si llegan las DOS (la URL firmada se pide por id).
  fotoInicialId?: string;
  fotoFinalId?: string;
  marca: MarcaAngulo;
  diferencias: VistaDiferenciaComparativa[];
  preexistentesSugeridos: PreexistenteSugerido[];
}

export interface VistaComparativo {
  estado: EstadoComparativo;
  modo: Modo;
  textoModo: string;
  motivoManual?: MotivoManual;
  analisisParcial?: boolean;
  sinBasePreexistentes: boolean;
  advertencias: string[];
  // Provisional mientras es borrador; definitivo desde la confirmación. Ausente = sin porcentaje (no hay ángulos comparables).
  porcentaje?: number;
  porcentajeProvisional: boolean;
  cobertura?: number;
  explicacionPorcentaje: string;
  explicacionCobertura: string;
  angulosExigidos: number;
  angulosComparables: number;
  confirmadoAt?: string;
  sinRespuesta: boolean;
  angulos: VistaAnguloComparativo[];
}

export type AccionAuditoria = 'confirmar' | 'corregir' | 'descartar' | 'reabrir';

export interface EntradaAuditoria {
  accion: AccionAuditoria;
  // Solo con «corregir».
  tipoFinal?: TipoDano;
  hallazgoInicialId?: string;
  comentario?: string;
}

export interface EntradaDiferencia {
  angulo: string;
  tipo: TipoDano;
  hallazgoInicialId?: string;
  comentario?: string;
}

export interface ResultadoAuditoriaApp {
  estado: EstadoDiferencia;
  categoria: Categoria | null;
  marca: MarcaAngulo;
}

export interface ResultadoConfirmacionApp {
  repetida: boolean;
  porcentaje?: number;
}

export interface UrlFirmada {
  url: string;
  expiraEnSegundos: number;
}
