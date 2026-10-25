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

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// HU19 · T57 — La vista del CLIENTE (la que el backend arma para ese rol). No trae IA, confianza, banda, borradores ni diferencias descartadas: solo lo que el conductor
// CONFIRMÓ. Las diferencias no traen `origen` ni `estado`.
export interface DiferenciaCliente {
  id: string;
  tipo?: TipoDano;
  tipoEtiqueta?: string;
  categoria?: Categoria;
  categoriaEtiqueta?: string;
  // Lo que escribió el conductor.
  comentario?: string;
  // El cliente ya había marcado «no coincide» sobre este mismo daño en el reporte inicial.
  clienteTeniaObservaciones: boolean;
  // Lo que el cliente señaló al responder (cuando ya respondió).
  marcaCliente: boolean;
  comentarioCliente?: string;
}

export interface AnguloCliente {
  angulo: string;
  etiqueta: string;
  resultado: ResultadoAngulo;
  textoExcepcion?: string;
  fotoInicialId?: string;
  fotoFinalId?: string;
  diferencias: DiferenciaCliente[];
}

export interface VistaComparativoCliente {
  // Desde que el conductor confirma: confirmado_conductor, validado_cliente, con_desacuerdo o resuelto_admin.
  estado: EstadoComparativo;
  modo: Modo;
  textoModo: string;
  sinBasePreexistentes: boolean;
  // Hay un reporte inicial aceptado al que enlazar (solo el indicador).
  reporteInicialDisponible: boolean;
  advertencias: string[];
  porcentaje?: number;
  porcentajeProvisional: boolean;
  cobertura?: number;
  explicacionPorcentaje: string;
  explicacionCobertura: string;
  angulosExigidos: number;
  angulosComparables: number;
  confirmadoAt?: string;
  respondidoAt?: string;
  conObservaciones?: boolean;
  comentarioCliente?: string;
  escaladoAt?: string;
  resueltoAt?: string;
  motivoResolucion?: string;
  // Lo calcula el servidor al leer (más de 24 h desde la confirmación sin respuesta); el silencio nunca valida.
  sinRespuesta: boolean;
  angulos: AnguloCliente[];
}

export interface MarcaRespuesta {
  diferenciaId: string;
  comentario?: string;
}

export interface EntradaRespuestaCliente {
  decision: 'validar' | 'desacuerdo';
  comentario?: string;
  marcas?: MarcaRespuesta[];
}

export interface ResultadoRespuestaApp {
  estado: EstadoComparativo;
  repetida: boolean;
  conObservaciones: boolean;
}

// GET …/estado: lo justo para pintar el botón de entrega del conductor y el aviso del cliente.
export interface EstadoParaPantalla {
  estado: EstadoComparativo | 'sin_reporte';
  cobroHabilitado: boolean;
  entregadoPorBypass: boolean | null;
  validadoAt: string | null;
}
