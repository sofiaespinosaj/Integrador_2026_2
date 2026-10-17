import { etiquetaTipoDano, textoBanda, ubicacionAproximada } from './textos';
import {
  ESTADOS_REPORTE,
  TIPOS_DANO,
  type AvisoDelConductor,
  type EstadoHallazgo,
  type FotoVista,
  type HallazgoVista,
  type OrigenHallazgo,
  type PendienteDelCliente,
  type RespuestaDelCliente,
  type RespuestaReporte,
  type ResumenReporte,
  type ZonaAproximada,
} from './tipos';

// HU15 · T33 · RH15-65 — Todo lo que llega del servidor pasa por aquí ANTES de llegar a una pantalla. Lo que no tiene la forma esperada se descarta (un
// hallazgo, una foto) o se rechaza (la vista entera), y los opcionales ausentes quedan AUSENTES: nunca un null ni un undefined a la vista. El servidor
// decide estados, bandas y «sin respuesta»; aquí solo se comprueba la forma.

export class RespuestaNoValida extends Error {
  constructor() {
    super('La respuesta del servidor no tiene la forma esperada');
    this.name = 'RespuestaNoValida';
  }
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const esEntero = (v: unknown, minimo: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= minimo;
const conteo = (v: unknown): number => (esEntero(v, 0) ? v : 0);
const enLista = <T extends string>(lista: readonly T[], v: unknown): v is T => typeof v === 'string' && (lista as readonly string[]).includes(v);

const ORIGENES: readonly OrigenHallazgo[] = ['ia', 'conductor', 'cliente'];
const ESTADOS_HALLAZGO: readonly EstadoHallazgo[] = ['propuesto', 'confirmado', 'descartado', 'agregado_a_mano'];
const BANDAS = ['baja', 'media', 'alta'] as const;
const GENERADO_POR = ['ia', 'manual'] as const;
const MOTIVOS_MANUAL = ['ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida', 'ajuste_discrepancia'] as const;
const ESTADOS_AVISO = ['aceptado', 'con_discrepancia'] as const;

function normalizarZona(zona: unknown): ZonaAproximada | null {
  if (ubicacionAproximada(zona) === null) return null;
  const { x, y, ancho, alto } = zona as ZonaAproximada;
  return { x, y, ancho, alto };
}

function normalizarHallazgo(h: unknown): HallazgoVista | null {
  if (!esObjeto(h) || !esTexto(h.id) || !esTexto(h.fotoId)) return null;
  if (!enLista(TIPOS_DANO, h.tipo) || !enLista(ORIGENES, h.origen) || !enLista(ESTADOS_HALLAZGO, h.estado)) return null;
  const zona = normalizarZona(h.zona);
  const banda = enLista(BANDAS, h.banda) ? h.banda : null;
  return {
    id: h.id,
    fotoId: h.fotoId,
    tipo: h.tipo,
    etiquetaTipo: etiquetaTipoDano(h.etiquetaTipo),
    ...(zona ? { zona } : {}),
    ...(banda ? { banda, textoBanda: textoBanda(banda) as string } : {}),
    origen: h.origen,
    estado: h.estado,
    ...(esTexto(h.descripcion) ? { descripcion: h.descripcion } : {}),
    ...(esTexto(h.comentario) ? { comentario: h.comentario } : {}),
    noCoincide: h.noCoincide === true,
    ...(esTexto(h.comentarioCliente) ? { comentarioCliente: h.comentarioCliente } : {}),
  };
}

function normalizarFoto(f: unknown): FotoVista | null {
  if (!esObjeto(f) || !esTexto(f.fotoId) || !esTexto(f.angulo)) return null;
  return { fotoId: f.fotoId, angulo: f.angulo, etiqueta: esTexto(f.etiqueta) ? f.etiqueta : 'Foto' };
}

const lista = <T>(v: unknown, uno: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(uno).filter((x): x is T => x !== null) : []);

function normalizarResumen(r: unknown): ResumenReporte | null {
  if (!esObjeto(r)) return null;
  return { confirmados: conteo(r.confirmados), descartados: conteo(r.descartados), agregados: conteo(r.agregados), propuestos: conteo(r.propuestos), bajaConfianza: conteo(r.bajaConfianza) };
}

function normalizarRespuestaDelCliente(r: unknown): RespuestaDelCliente | null {
  if (!esObjeto(r) || !esTexto(r.respondidoAt) || typeof r.aceptado !== 'boolean') return null;
  return { respondidoAt: r.respondidoAt, aceptado: r.aceptado, conCorrecciones: r.conCorrecciones === true, ...(esTexto(r.comentario) ? { comentario: r.comentario } : {}) };
}

export function normalizarRespuesta(datos: unknown): RespuestaReporte {
  if (!esObjeto(datos)) throw new RespuestaNoValida();
  if (datos.disponible === false) return { disponible: false };
  if (datos.disponible !== true) throw new RespuestaNoValida();
  if (!esTexto(datos.id) || !esEntero(datos.version, 1) || !enLista(ESTADOS_REPORTE, datos.estado)) throw new RespuestaNoValida();
  if (!Array.isArray(datos.fotos) || !Array.isArray(datos.hallazgos)) throw new RespuestaNoValida();

  const resumen = normalizarResumen(datos.resumen);
  const respuesta = normalizarRespuestaDelCliente(datos.respuesta);
  const anterior = esObjeto(datos.respuestaAnterior) && esTexto(datos.respuestaAnterior.comentario) ? { comentario: datos.respuestaAnterior.comentario } : null;
  return {
    disponible: true,
    id: datos.id,
    version: datos.version,
    estado: datos.estado,
    ...(esTexto(datos.enviadoAt) ? { enviadoAt: datos.enviadoAt } : {}),
    ...(esTexto(datos.respondidoAt) ? { respondidoAt: datos.respondidoAt } : {}),
    sinRespuesta: datos.sinRespuesta === true,
    fotos: lista(datos.fotos, normalizarFoto),
    hallazgos: lista(datos.hallazgos, normalizarHallazgo),
    ...(enLista(GENERADO_POR, datos.generadoPor) ? { generadoPor: datos.generadoPor } : {}),
    ...(enLista(MOTIVOS_MANUAL, datos.motivoManual) ? { motivoManual: datos.motivoManual } : {}),
    ...(typeof datos.analisisParcial === 'boolean' ? { analisisParcial: datos.analisisParcial } : {}),
    ...(esEntero(datos.ronda, 0) ? { ronda: datos.ronda } : {}),
    ...(typeof datos.escalado === 'boolean' ? { escalado: datos.escalado } : {}),
    ...(resumen ? { resumen } : {}),
    ...(respuesta ? { respuesta } : {}),
    ...(anterior ? { respuestaAnterior: anterior } : {}),
  };
}

export function normalizarAvisos(datos: unknown): AvisoDelConductor[] {
  return lista(datos, (a): AvisoDelConductor | null => {
    if (!esObjeto(a) || !esTexto(a.servicioId) || !esTexto(a.reporteId) || !esEntero(a.version, 1) || !enLista(ESTADOS_AVISO, a.estado) || !esTexto(a.respondidoAt)) return null;
    return { servicioId: a.servicioId, reporteId: a.reporteId, version: a.version, estado: a.estado, conCorrecciones: a.conCorrecciones === true, respondidoAt: a.respondidoAt, escalado: a.escalado === true };
  });
}

export function normalizarPendientes(datos: unknown): PendienteDelCliente[] {
  return lista(datos, (p): PendienteDelCliente | null => {
    if (!esObjeto(p) || !esTexto(p.servicioId) || !esTexto(p.reporteId) || !esEntero(p.version, 1) || !esTexto(p.enviadoAt)) return null;
    return { servicioId: p.servicioId, reporteId: p.reporteId, version: p.version, enviadoAt: p.enviadoAt, sinRespuesta: p.sinRespuesta === true };
  });
}
