import { bandaDeConfianza, TEXTO_BANDA, type BandaConfianza } from '../../reportes-inicial/domain/bandas-confianza.js';
import { buscarAngulo } from '../../inspecciones/domain/plantilla-angulos.js';
import { ETIQUETAS_TIPO_DANO } from '../../reportes-inicial/domain/tipos-dano.js';
import { ETIQUETAS_CATEGORIA, esVigente, type Categoria } from '../domain/clasificacion.js';
import { puedeVerElCliente } from '../domain/estados.js';
import { plazoSinRespuestaVencido, LIMITES_COMPARATIVO } from '../domain/limites.js';
import { explicarCobertura, explicarPorcentaje, resumirAuditado, type AnguloParaCalculo, type ResumenComparativo } from '../domain/porcentaje.js';
import type { AnguloRegistro, DiferenciaRegistro, MetricasAdmin, PreexistenteSugerido, ReporteRegistro } from './comparativos.repositorio.js';

// HU19 · T33 — Las vistas del reporte comparativo POR ROL (design §5.1). Una sola función pura; el controlador no devuelve nunca una fila de la base.
//  · CONDUCTOR: todo lo que audita, con la confianza solo como BANDA («baja/media/alta», provisional), nunca el número.
//  · ADMINISTRADOR: lectura completa, con el número de la confianza y la banda, y el porcentaje crudo de la IA (para medir correcciones).
//  · CLIENTE (desde `confirmado_conductor`): modo, porcentaje con su frase y cobertura, fotos por ángulo (ids opacos para pedir la URL), solo las diferencias
//    CONFIRMADAS con su categoría, y los ángulos no comparables con su motivo. NUNCA `tipo_ia`, confianza, banda, descartadas, borradores ni valores de la IA.
// Las rutas de Storage no salen nunca; las fotos se piden por id y el backend entrega una URL firmada de vida corta.

export type RolVista = 'conductor' | 'cliente' | 'admin';

const ETIQUETA_MOTIVO: Readonly<Record<string, string>> = Object.freeze({
  espacio_insuficiente: 'No había espacio para fotografiar este ángulo',
  acceso_bloqueado: 'No se pudo acceder a esta parte del vehículo',
  condiciones_inseguras: 'Había condiciones inseguras para fotografiar',
  iluminacion_insuficiente: 'No había luz suficiente para una foto clara',
  falla_del_dispositivo: 'Hubo una falla técnica del teléfono o de la cámara',
});

export interface VistaDiferencia {
  id: string;
  origen?: 'ia' | 'conductor';
  tipo: string | null;
  tipoEtiqueta: string | null;
  estado?: string;
  categoria: Categoria | null;
  categoriaEtiqueta: string | null;
  descripcion?: string | null;
  tipoIa?: string | null;
  banda?: BandaConfianza | null;
  textoBanda?: string | null;
  // Solo el administrador.
  confianza?: number | null;
  // Solo el administrador: quién auditó la diferencia y cuándo (hora del servidor); null si nadie la ha tocado.
  corregidoPor?: string | null;
  corregidoAt?: string | null;
  hallazgoInicialId?: string | null;
  comentario: string | null;
  // En el cliente: la diferencia es un hallazgo del reporte inicial que el cliente había marcado con observaciones.
  clienteTeniaObservaciones?: boolean;
  marcaCliente?: boolean;
  comentarioCliente?: string | null;
}

export interface VistaAngulo {
  angulo: string;
  etiqueta: string;
  resultado: string;
  motivoExcepcion: string | null;
  textoExcepcion: string | null;
  // Ids opacos de las fotos: solo en los ángulos comparables (la URL firmada se pide por id).
  fotoInicialId: string | null;
  fotoFinalId: string | null;
  estadoIa?: string;
  marca?: string;
  diferencias: VistaDiferencia[];
  // Solo conductor/admin: hallazgos del reporte inicial aceptado en este ángulo (para enlazar).
  preexistentesSugeridos?: Array<{ hallazgoId: string; tipo: string; tipoEtiqueta: string; noCoincide: boolean }>;
}

export interface VistaReporte {
  estado: string;
  modo: 'ia' | 'manual';
  textoModo: string;
  motivoManual?: string | null;
  analisisParcial?: boolean;
  sinBasePreexistentes: boolean;
  // Hay un reporte inicial aceptado al que enlazar desde la pantalla (solo el indicador: nunca el id).
  reporteInicialDisponible: boolean;
  advertencias: string[];
  // Provisional mientras es borrador (conductor/admin); definitivo desde la confirmación.
  porcentaje: number | null;
  porcentajeProvisional: boolean;
  cobertura: number | null;
  explicacionPorcentaje: string;
  explicacionCobertura: string;
  angulosExigidos: number;
  angulosComparables: number;
  confirmadoAt: string | null;
  respondidoAt: string | null;
  conObservaciones: boolean | null;
  comentarioCliente: string | null;
  escaladoAt: string | null;
  resueltoAt: string | null;
  motivoResolucion: string | null;
  sinRespuesta: boolean;
  angulos: VistaAngulo[];
  // Solo el administrador.
  porcentajeIa?: number | null;
  proveedor?: string | null;
  modelo?: string | null;
  versionPrompt?: string | null;
  llamadas?: number;
  tokens?: number;
  // Tiempos y conteos de la auditoría (hu19_metricas_servicio). Lo agrega el caso de uso de lectura; nunca el cliente ni el conductor.
  metricas?: MetricasAdmin;
}

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString());
const etiquetaDe = (angulo: string): string => buscarAngulo(angulo)?.etiqueta ?? angulo;

function bandaDe(d: DiferenciaRegistro): { banda: BandaConfianza | null; textoBanda: string | null } {
  const banda = d.confianza === null ? null : bandaDeConfianza(d.confianza);
  return { banda, textoBanda: banda === null ? null : TEXTO_BANDA[banda] };
}

function resumenParaMostrar(reporte: ReporteRegistro, angulos: AnguloRegistro[], diferencias: DiferenciaRegistro[]): { resumen: ResumenComparativo; provisional: boolean } {
  // Confirmado (o posterior): lo que fijó la base al confirmar. Borrador: se calcula sobre lo auditado hasta ahora (provisional).
  if (reporte.angulosComparables !== null && reporte.angulosExigidos !== null && reporte.angulosConCambios !== null) {
    const comparables = reporte.angulosComparables;
    return {
      provisional: false,
      resumen: {
        exigidos: reporte.angulosExigidos,
        comparables,
        conCambios: reporte.angulosConCambios,
        porcentaje: reporte.porcentajeFinal,
        cobertura: reporte.angulosExigidos === 0 ? null : comparables / reporte.angulosExigidos,
      },
    };
  }
  const paraCalculo: AnguloParaCalculo[] = angulos.map((a) => ({
    resultado: a.resultado,
    diferencias: diferencias.filter((d) => d.anguloId === a.id).map((d) => ({ origen: d.origen, estado: d.estado, categoria: d.categoria })),
  }));
  return { resumen: resumirAuditado(paraCalculo), provisional: true };
}

export interface EntradaVista {
  rol: RolVista;
  reporte: ReporteRegistro;
  angulos: AnguloRegistro[];
  diferencias: DiferenciaRegistro[];
  preexistentes: PreexistenteSugerido[];
  ahora: Date;
}

export function construirVista({ rol, reporte, angulos, diferencias, preexistentes, ahora }: EntradaVista): VistaReporte {
  const esCliente = rol === 'cliente';
  const { resumen, provisional } = resumenParaMostrar(reporte, angulos, diferencias);
  const noCoincide = new Map(preexistentes.map((p) => [p.hallazgoId, p.noCoincide]));

  const advertencias: string[] = [];
  if (reporte.sinBasePreexistentes) advertencias.push('Sin base de preexistentes: este servicio no tiene un reporte inicial aceptado, así que no se pueden distinguir los daños que ya existían.');
  if (!esCliente && reporte.analisisParcial) advertencias.push('El análisis automático quedó incompleto: revisa a mano los ángulos que no se analizaron.');

  const vistaAngulos: VistaAngulo[] = angulos.map((a) => {
    const suyas = diferencias.filter((d) => d.anguloId === a.id);
    const base: VistaAngulo = {
      angulo: a.angulo,
      etiqueta: etiquetaDe(a.angulo),
      resultado: a.resultado,
      motivoExcepcion: a.excepcionMotivo,
      textoExcepcion: a.excepcionMotivo === null ? null : (ETIQUETA_MOTIVO[a.excepcionMotivo] ?? null),
      fotoInicialId: a.resultado === 'comparable' ? a.fotoInicialId : null,
      fotoFinalId: a.resultado === 'comparable' ? a.fotoFinalId : null,
      diferencias: [],
    };
    if (esCliente) {
      // Solo lo confirmado por el conductor; nada de IA, borradores ni descartadas.
      base.diferencias = suyas
        .filter((d) => esVigente(d.estado))
        .map((d) => ({
          id: d.id,
          tipo: d.tipoFinal,
          tipoEtiqueta: d.tipoFinal === null ? null : (ETIQUETAS_TIPO_DANO[d.tipoFinal] ?? null),
          categoria: d.categoria,
          categoriaEtiqueta: d.categoria === null ? null : ETIQUETAS_CATEGORIA[d.categoria],
          comentario: d.comentarioConductor,
          clienteTeniaObservaciones: d.categoria === 'preexistente' && d.hallazgoInicialId !== null && noCoincide.get(d.hallazgoInicialId) === true,
          marcaCliente: d.marcaCliente,
          comentarioCliente: d.comentarioCliente,
        }));
      return base;
    }
    base.estadoIa = a.estadoIa;
    base.marca = a.marca;
    base.preexistentesSugeridos = preexistentes
      .filter((p) => p.angulo === a.angulo)
      .map((p) => ({ hallazgoId: p.hallazgoId, tipo: p.tipo, tipoEtiqueta: ETIQUETAS_TIPO_DANO[p.tipo], noCoincide: p.noCoincide }));
    base.diferencias = suyas.map((d) => {
      const { banda, textoBanda } = bandaDe(d);
      const v: VistaDiferencia = {
        id: d.id,
        origen: d.origen,
        tipo: d.tipoFinal,
        tipoEtiqueta: d.tipoFinal === null ? null : (ETIQUETAS_TIPO_DANO[d.tipoFinal] ?? null),
        estado: d.estado,
        categoria: d.categoria,
        categoriaEtiqueta: d.categoria === null ? null : ETIQUETAS_CATEGORIA[d.categoria],
        descripcion: d.descripcionIa,
        tipoIa: d.tipoIa,
        banda,
        textoBanda,
        hallazgoInicialId: d.hallazgoInicialId,
        comentario: d.comentarioConductor,
        marcaCliente: d.marcaCliente,
        comentarioCliente: d.comentarioCliente,
      };
      // El número exacto de la confianza solo lo ve el administrador (no está calibrada: nunca se muestra como porcentaje).
      if (rol === 'admin') {
        v.confianza = d.confianza;
        v.corregidoPor = d.corregidoPor;
        v.corregidoAt = d.corregidoAt === null ? null : d.corregidoAt.toISOString();
      }
      return v;
    });
    return base;
  });

  const vista: VistaReporte = {
    estado: reporte.estado,
    modo: reporte.generadoPor,
    textoModo: reporte.generadoPor === 'ia' ? 'Comparación con apoyo de análisis automático, revisada por tu conductor' : 'Revisado por tu conductor, sin análisis automático',
    sinBasePreexistentes: reporte.sinBasePreexistentes,
    reporteInicialDisponible: reporte.reporteInicialId !== null,
    advertencias,
    porcentaje: resumen.porcentaje,
    porcentajeProvisional: provisional,
    cobertura: resumen.cobertura,
    explicacionPorcentaje: explicarPorcentaje(resumen),
    explicacionCobertura: explicarCobertura(resumen),
    angulosExigidos: resumen.exigidos,
    angulosComparables: resumen.comparables,
    confirmadoAt: iso(reporte.confirmadoAt),
    respondidoAt: iso(reporte.respondidoAt),
    conObservaciones: reporte.conObservaciones,
    comentarioCliente: reporte.comentarioCliente,
    escaladoAt: iso(reporte.escaladoAt),
    resueltoAt: iso(reporte.resueltoAt),
    motivoResolucion: reporte.motivoResolucion,
    // «Sin respuesta» se calcula al leer; el silencio NUNCA valida (RH19-49).
    sinRespuesta: reporte.estado === 'confirmado_conductor' && reporte.confirmadoAt !== null && plazoSinRespuestaVencido(reporte.confirmadoAt, ahora, LIMITES_COMPARATIVO.horasSinRespuesta),
    angulos: vistaAngulos,
  };
  if (!esCliente) {
    vista.motivoManual = reporte.motivoManual;
    vista.analisisParcial = reporte.analisisParcial;
  }
  if (rol === 'admin') {
    vista.porcentajeIa = reporte.porcentajeIa;
    vista.proveedor = reporte.proveedor;
    vista.modelo = reporte.modelo;
    vista.versionPrompt = reporte.versionPrompt;
    vista.llamadas = reporte.llamadas;
    vista.tokens = reporte.tokens;
  }
  return vista;
}

// El cliente solo ve el reporte desde que el conductor lo confirma (RH19-40).
export function reporteVisibleParaElRol(rol: RolVista, reporte: Pick<ReporteRegistro, 'estado'>): boolean {
  return rol !== 'cliente' || puedeVerElCliente(reporte.estado);
}
