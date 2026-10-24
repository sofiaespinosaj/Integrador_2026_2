import {
  ESTADOS_COMPARATIVO,
  TIPOS_DANO,
  type AnguloCliente,
  type BandaConfianza,
  type Categoria,
  type DiferenciaCliente,
  type EstadoDiferencia,
  type MarcaAngulo,
  type MotivoManual,
  type PreexistenteSugerido,
  type ResultadoAngulo,
  type VistaAnguloComparativo,
  type VistaComparativo,
  type VistaComparativoCliente,
  type VistaDiferenciaComparativa,
} from './tipos';

// HU19 · T37 — Todo lo que llega del servidor pasa por aquí ANTES de llegar a una pantalla. Lo que no tiene la forma esperada se descarta (un ángulo, una
// diferencia) o se rechaza (la vista entera), y los opcionales ausentes quedan AUSENTES: nunca un null ni un undefined a la vista. El servidor decide
// estados, categorías y porcentajes; aquí solo se comprueba la forma. El número de la confianza no se copia nunca.

export class RespuestaNoValida extends Error {
  constructor() {
    super('La respuesta del servidor no tiene la forma esperada');
    this.name = 'RespuestaNoValida';
  }
}

export const TIPO_DANO_DESCONOCIDO = 'Otro daño';

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const entero = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const enLista = <T extends string>(lista: readonly T[], v: unknown): v is T => typeof v === 'string' && (lista as readonly string[]).includes(v);
const opcional = <K extends string, V>(clave: K, valor: V | null | undefined | false): { [P in K]?: V } => (valor === null || valor === undefined || valor === false ? {} : ({ [clave]: valor } as { [P in K]?: V }));

const MODOS = ['ia', 'manual'] as const;
const RESULTADOS: readonly ResultadoAngulo[] = ['comparable', 'no_comparable', 'sin_base_inicial'];
const MARCAS: readonly MarcaAngulo[] = ['pendiente', 'igual', 'con_diferencias'];
const ESTADOS_DIFERENCIA: readonly EstadoDiferencia[] = ['propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano'];
const ORIGENES = ['ia', 'conductor'] as const;
const CATEGORIAS: readonly Categoria[] = ['preexistente', 'alteracion_pintura', 'dano_nuevo'];
const BANDAS: readonly BandaConfianza[] = ['baja', 'media', 'alta'];
const MOTIVOS: readonly MotivoManual[] = ['ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida'];

// La etiqueta la manda el servidor (en español); si falta o es basura, «Otro daño».
function etiquetaTipo(etiqueta: unknown): string {
  if (typeof etiqueta !== 'string') return TIPO_DANO_DESCONOCIDO;
  const limpia = etiqueta.trim();
  return limpia === '' || limpia.length > 60 || /^(null|undefined|nan)$/i.test(limpia) ? TIPO_DANO_DESCONOCIDO : limpia;
}

function normalizarDiferencia(d: unknown): VistaDiferenciaComparativa | null {
  if (!esObjeto(d) || !esTexto(d.id) || !enLista(ORIGENES, d.origen) || !enLista(ESTADOS_DIFERENCIA, d.estado)) return null;
  const tipo = enLista(TIPOS_DANO, d.tipo) ? d.tipo : null;
  const banda = enLista(BANDAS, d.banda) ? d.banda : null;
  const categoria = enLista(CATEGORIAS, d.categoria) ? d.categoria : null;
  return {
    id: d.id,
    origen: d.origen,
    estado: d.estado,
    ...opcional('tipo', tipo),
    ...(tipo ? { tipoEtiqueta: etiquetaTipo(d.tipoEtiqueta) } : {}),
    ...opcional('categoria', categoria),
    ...(categoria && esTexto(d.categoriaEtiqueta) ? { categoriaEtiqueta: d.categoriaEtiqueta } : {}),
    ...opcional('descripcion', esTexto(d.descripcion) ? d.descripcion : null),
    ...(banda ? { banda, ...opcional('textoBanda', esTexto(d.textoBanda) ? d.textoBanda : null) } : {}),
    ...opcional('hallazgoInicialId', esTexto(d.hallazgoInicialId) ? d.hallazgoInicialId : null),
    ...opcional('comentario', esTexto(d.comentario) ? d.comentario : null),
  };
}

function normalizarPreexistente(p: unknown): PreexistenteSugerido | null {
  if (!esObjeto(p) || !esTexto(p.hallazgoId) || !enLista(TIPOS_DANO, p.tipo)) return null;
  return { hallazgoId: p.hallazgoId, tipo: p.tipo, tipoEtiqueta: etiquetaTipo(p.tipoEtiqueta), noCoincide: p.noCoincide === true };
}

function normalizarAngulo(a: unknown): VistaAnguloComparativo | null {
  if (!esObjeto(a) || !esTexto(a.angulo) || !enLista(RESULTADOS, a.resultado)) return null;
  // Las fotos solo cuentan en un ángulo comparable y solo si llegan las dos: un par roto no se muestra.
  const conPar = a.resultado === 'comparable' && esTexto(a.fotoInicialId) && esTexto(a.fotoFinalId);
  const lista = <T>(valor: unknown, convertir: (x: unknown) => T | null): T[] => (Array.isArray(valor) ? valor.map(convertir).filter((x): x is T => x !== null) : []);
  return {
    angulo: a.angulo,
    etiqueta: esTexto(a.etiqueta) ? a.etiqueta : a.angulo,
    resultado: a.resultado,
    ...opcional('textoExcepcion', esTexto(a.textoExcepcion) ? a.textoExcepcion : null),
    ...(conPar ? { fotoInicialId: a.fotoInicialId as string, fotoFinalId: a.fotoFinalId as string } : {}),
    marca: enLista(MARCAS, a.marca) ? a.marca : 'pendiente',
    diferencias: lista(a.diferencias, normalizarDiferencia),
    preexistentesSugeridos: lista(a.preexistentesSugeridos, normalizarPreexistente),
  };
}

// 0–100; fuera de rango o no numérico = sin porcentaje (nunca un 0 % por error).
const porcentajeValido = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null);

export function normalizarVista(bruta: unknown): VistaComparativo {
  if (!esObjeto(bruta) || !enLista(ESTADOS_COMPARATIVO, bruta.estado) || !enLista(MODOS, bruta.modo) || !Array.isArray(bruta.angulos)) throw new RespuestaNoValida();
  const cobertura = typeof bruta.cobertura === 'number' && Number.isFinite(bruta.cobertura) && bruta.cobertura >= 0 && bruta.cobertura <= 1 ? bruta.cobertura : null;
  return {
    estado: bruta.estado,
    modo: bruta.modo,
    textoModo: esTexto(bruta.textoModo) ? bruta.textoModo : '',
    ...opcional('motivoManual', enLista(MOTIVOS, bruta.motivoManual) ? bruta.motivoManual : null),
    ...(bruta.analisisParcial === true ? { analisisParcial: true } : {}),
    sinBasePreexistentes: bruta.sinBasePreexistentes === true,
    advertencias: Array.isArray(bruta.advertencias) ? bruta.advertencias.filter(esTexto) : [],
    ...opcional('porcentaje', porcentajeValido(bruta.porcentaje)),
    porcentajeProvisional: bruta.porcentajeProvisional === true,
    ...opcional('cobertura', cobertura),
    explicacionPorcentaje: esTexto(bruta.explicacionPorcentaje) ? bruta.explicacionPorcentaje : '',
    explicacionCobertura: esTexto(bruta.explicacionCobertura) ? bruta.explicacionCobertura : '',
    angulosExigidos: entero(bruta.angulosExigidos),
    angulosComparables: entero(bruta.angulosComparables),
    ...opcional('confirmadoAt', esTexto(bruta.confirmadoAt) ? bruta.confirmadoAt : null),
    sinRespuesta: bruta.sinRespuesta === true,
    angulos: bruta.angulos.map(normalizarAngulo).filter((a): a is VistaAnguloComparativo => a !== null),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// HU19 · T57 — La vista del CLIENTE. Mismas reglas: lo que no tiene la forma esperada se descarta o se rechaza; los opcionales ausentes quedan AUSENTES. Solo se copian las
// claves conocidas, así que ni la IA, ni la confianza, ni un borrador llegan a la pantalla aunque el servidor los mandara por error.
const ESTADOS_QUE_VE_EL_CLIENTE = ['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin'] as const;

function normalizarDiferenciaCliente(d: unknown): DiferenciaCliente | null {
  if (!esObjeto(d) || !esTexto(d.id)) return null;
  const tipo = enLista(TIPOS_DANO, d.tipo) ? d.tipo : null;
  const categoria = enLista(CATEGORIAS, d.categoria) ? d.categoria : null;
  return {
    id: d.id,
    ...opcional('tipo', tipo),
    ...(tipo ? { tipoEtiqueta: etiquetaTipo(d.tipoEtiqueta) } : {}),
    ...opcional('categoria', categoria),
    ...(categoria && esTexto(d.categoriaEtiqueta) ? { categoriaEtiqueta: d.categoriaEtiqueta } : {}),
    ...opcional('comentario', esTexto(d.comentario) ? d.comentario : null),
    clienteTeniaObservaciones: d.clienteTeniaObservaciones === true,
    marcaCliente: d.marcaCliente === true,
    ...opcional('comentarioCliente', esTexto(d.comentarioCliente) ? d.comentarioCliente : null),
  };
}

function normalizarAnguloCliente(a: unknown): AnguloCliente | null {
  if (!esObjeto(a) || !esTexto(a.angulo) || !enLista(RESULTADOS, a.resultado)) return null;
  const conPar = a.resultado === 'comparable' && esTexto(a.fotoInicialId) && esTexto(a.fotoFinalId);
  return {
    angulo: a.angulo,
    etiqueta: esTexto(a.etiqueta) ? a.etiqueta : a.angulo,
    resultado: a.resultado,
    ...opcional('textoExcepcion', esTexto(a.textoExcepcion) ? a.textoExcepcion : null),
    ...(conPar ? { fotoInicialId: a.fotoInicialId as string, fotoFinalId: a.fotoFinalId as string } : {}),
    diferencias: Array.isArray(a.diferencias) ? a.diferencias.map(normalizarDiferenciaCliente).filter((d): d is DiferenciaCliente => d !== null) : [],
  };
}

export function normalizarVistaCliente(bruta: unknown): VistaComparativoCliente {
  if (!esObjeto(bruta) || !enLista(ESTADOS_QUE_VE_EL_CLIENTE, bruta.estado) || !enLista(MODOS, bruta.modo) || !Array.isArray(bruta.angulos)) throw new RespuestaNoValida();
  const cobertura = typeof bruta.cobertura === 'number' && Number.isFinite(bruta.cobertura) && bruta.cobertura >= 0 && bruta.cobertura <= 1 ? bruta.cobertura : null;
  const texto = (v: unknown): string | null => (esTexto(v) ? v : null);
  return {
    estado: bruta.estado,
    modo: bruta.modo,
    textoModo: esTexto(bruta.textoModo) ? bruta.textoModo : '',
    sinBasePreexistentes: bruta.sinBasePreexistentes === true,
    reporteInicialDisponible: bruta.reporteInicialDisponible === true,
    advertencias: Array.isArray(bruta.advertencias) ? bruta.advertencias.filter(esTexto) : [],
    ...opcional('porcentaje', porcentajeValido(bruta.porcentaje)),
    porcentajeProvisional: bruta.porcentajeProvisional === true,
    ...opcional('cobertura', cobertura),
    explicacionPorcentaje: esTexto(bruta.explicacionPorcentaje) ? bruta.explicacionPorcentaje : '',
    explicacionCobertura: esTexto(bruta.explicacionCobertura) ? bruta.explicacionCobertura : '',
    angulosExigidos: entero(bruta.angulosExigidos),
    angulosComparables: entero(bruta.angulosComparables),
    ...opcional('confirmadoAt', texto(bruta.confirmadoAt)),
    ...opcional('respondidoAt', texto(bruta.respondidoAt)),
    ...(typeof bruta.conObservaciones === 'boolean' ? { conObservaciones: bruta.conObservaciones } : {}),
    ...opcional('comentarioCliente', texto(bruta.comentarioCliente)),
    ...opcional('escaladoAt', texto(bruta.escaladoAt)),
    ...opcional('resueltoAt', texto(bruta.resueltoAt)),
    ...opcional('motivoResolucion', texto(bruta.motivoResolucion)),
    sinRespuesta: bruta.sinRespuesta === true,
    angulos: bruta.angulos.map(normalizarAnguloCliente).filter((a): a is AnguloCliente => a !== null),
  };
}
