import { buscarAngulo } from '../../inspecciones/domain/plantilla-angulos.js';
import { TEXTO_BANDA, bandaDeConfianza, type BandaConfianza } from '../domain/bandas-confianza.js';
import { esBorrador, puedeVerElCliente, type EstadoReporte } from '../domain/estados.js';
import { plazoSinRespuestaVencido, type LimitesReporte } from '../domain/limites.js';
import { etiquetaTipoDano, type TipoDano } from '../domain/tipos-dano.js';
import type { ZonaAproximada } from '../domain/validador-salida.js';
import type { EstadoHallazgo, FotoDeInspeccion, GeneradoPor, HallazgoRegistro, MotivoManual, OrigenHallazgo, ReporteRegistro } from './reportes.repositorio.js';

// HU15 · T11 · RH15-27, RH15-65, RH15-17 — La vista del reporte RECORTADA SEGÚN EL ROL. PURA: sin base ni red. Es la ÚNICA puerta por la que un
// reporte sale del backend, y por eso el recorte vive aquí y no en cada controlador:
//  · el CLIENTE solo ve el reporte desde «enviado_cliente», y de él solo los hallazgos confirmados o agregados a mano; NUNCA la banda ni el
//    número de confianza, ni borradores, ni descartados, ni sin revisar, ni nada técnico del análisis (proveedor, tokens, rutas…);
//  · el CONDUCTOR y el ADMINISTRADOR ven todo el reporte con la BANDA de confianza (jamás el número, que queda en la base para HU26);
//  · cualquier otro rol no recibe nada.
// Nunca `NaN`, `undefined` ni `null` hacia la app: lo que no hay, se omite. Las fechas salen como texto ISO (las pone el servidor).

export interface VistaFoto {
  fotoId: string;
  angulo: string;
  etiqueta: string;
}

export interface VistaHallazgo {
  id: string;
  fotoId: string;
  tipo: TipoDano;
  etiquetaTipo: string;
  zona?: ZonaAproximada;
  // Solo para el conductor y el administrador, y solo en hallazgos de IA con una confianza válida.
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

export interface VistaReporte {
  disponible: true;
  id: string;
  version: number;
  estado: EstadoReporte;
  enviadoAt?: string;
  respondidoAt?: string;
  // Se CALCULA al leer (enviado + 24 h, hora del servidor): no es un estado ni una columna.
  sinRespuesta: boolean;
  fotos: VistaFoto[];
  hallazgos: VistaHallazgo[];
  // --- solo conductor y administrador ---
  generadoPor?: GeneradoPor;
  motivoManual?: MotivoManual;
  analisisParcial?: boolean;
  ronda?: number;
  escalado?: boolean;
  resumen?: ResumenReporte;
  respuesta?: { respondidoAt: string; aceptado: boolean; conCorrecciones: boolean; comentario?: string };
  respuestaAnterior?: { comentario: string };
}

export interface VistaNoDisponible {
  disponible: false;
}

export interface EntradaVista {
  rol: string;
  reporte: ReporteRegistro;
  hallazgos: readonly HallazgoRegistro[];
  fotos: readonly FotoDeInspeccion[];
  // La versión anterior del reporte (la «reemplazado»), si la hay; solo se usa para el conductor y el administrador.
  anterior: ReporteRegistro | null;
  // La hora del servidor.
  ahora: Date;
  limites: LimitesReporte;
}

const iso = (fecha: Date | null): string | undefined => (fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha.toISOString() : undefined);
const ordenDe = (angulo: string) => buscarAngulo(angulo)?.orden ?? Number.POSITIVE_INFINITY;

function vistaDeFotos(fotos: readonly FotoDeInspeccion[]): VistaFoto[] {
  return [...fotos]
    .sort((a, b) => {
      const porOrden = ordenDe(a.angulo) - ordenDe(b.angulo);
      // Infinity − Infinity es NaN: dos ángulos desconocidos se desempatan por identificador.
      return porOrden !== 0 && !Number.isNaN(porOrden) ? porOrden : a.angulo.localeCompare(b.angulo) || a.id.localeCompare(b.id);
    })
    .map((f) => ({ fotoId: f.id, angulo: f.angulo, etiqueta: buscarAngulo(f.angulo)?.etiqueta ?? 'Foto' }));
}

function vistaDeHallazgo(h: HallazgoRegistro, conBanda: boolean): VistaHallazgo {
  const banda = conBanda && h.confianza !== null ? bandaDeConfianza(h.confianza) : null;
  return {
    id: h.id,
    fotoId: h.fotoId,
    tipo: h.tipo,
    etiquetaTipo: etiquetaTipoDano(h.tipo) ?? 'Otro daño',
    ...(h.zona ? { zona: h.zona } : {}),
    ...(banda ? { banda, textoBanda: TEXTO_BANDA[banda] } : {}),
    origen: h.origen,
    estado: h.estado,
    ...(h.descripcion ? { descripcion: h.descripcion } : {}),
    ...(h.comentario ? { comentario: h.comentario } : {}),
    noCoincide: h.noCoincide,
    ...(h.comentarioCliente ? { comentarioCliente: h.comentarioCliente } : {}),
  };
}

function resumenDe(hallazgos: readonly HallazgoRegistro[]): ResumenReporte {
  const cuenta = (estado: EstadoHallazgo) => hallazgos.filter((h) => h.estado === estado).length;
  return {
    confirmados: cuenta('confirmado'),
    descartados: cuenta('descartado'),
    agregados: cuenta('agregado_a_mano'),
    propuestos: cuenta('propuesto'),
    bajaConfianza: hallazgos.filter((h) => h.estado !== 'descartado' && h.confianza !== null && bandaDeConfianza(h.confianza) === 'baja').length,
  };
}

export function construirVista(entrada: EntradaVista): VistaReporte | VistaNoDisponible {
  const { rol, reporte, hallazgos, fotos, anterior, ahora, limites } = entrada;
  const esCliente = rol === 'cliente';
  const esPersonal = rol === 'conductor' || rol === 'admin';
  // Un rol que no es ninguno de los tres nunca recibe nada.
  if (!esCliente && !esPersonal) return { disponible: false };
  if (esCliente && !puedeVerElCliente(reporte.estado)) return { disponible: false };

  const sinRespuesta =
    reporte.estado === 'enviado_cliente' && reporte.enviadoAt !== null && plazoSinRespuestaVencido(reporte.enviadoAt, ahora, limites.horasSinRespuesta);

  // Al cliente solo llega lo que el conductor confirmó o agregó (y lo que el propio cliente agregó): nunca lo propuesto ni lo descartado.
  const visibles = esCliente ? hallazgos.filter((h) => h.estado === 'confirmado' || h.estado === 'agregado_a_mano') : hallazgos;

  const base: VistaReporte = {
    disponible: true,
    id: reporte.id,
    version: reporte.version,
    estado: reporte.estado,
    ...(iso(reporte.enviadoAt) ? { enviadoAt: iso(reporte.enviadoAt) } : {}),
    ...(iso(reporte.respondidoAt) ? { respondidoAt: iso(reporte.respondidoAt) } : {}),
    sinRespuesta,
    fotos: vistaDeFotos(fotos),
    hallazgos: visibles.map((h) => vistaDeHallazgo(h, esPersonal)),
  };
  if (esCliente) return base;

  const respondido = iso(reporte.respondidoAt);
  const comentarioAnterior = anterior?.comentarioCliente;
  return {
    ...base,
    generadoPor: reporte.generadoPor,
    ...(reporte.motivoManual ? { motivoManual: reporte.motivoManual } : {}),
    analisisParcial: reporte.analisisParcial,
    ronda: reporte.ronda,
    escalado: reporte.escaladoAt !== null,
    resumen: resumenDe(hallazgos),
    ...(respondido
      ? {
          respuesta: {
            respondidoAt: respondido,
            aceptado: reporte.estado === 'aceptado',
            conCorrecciones: reporte.conCorrecciones ?? false,
            ...(reporte.comentarioCliente ? { comentario: reporte.comentarioCliente } : {}),
          },
        }
      : {}),
    // Solo tiene sentido mientras el conductor trabaja la versión nueva.
    ...(esBorrador(reporte.estado) && comentarioAnterior ? { respuestaAnterior: { comentario: comentarioAnterior } } : {}),
  };
}
