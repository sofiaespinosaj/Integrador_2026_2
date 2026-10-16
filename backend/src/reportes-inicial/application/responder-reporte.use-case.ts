import { LIMITES_REPORTE, type LimitesReporte } from '../domain/limites.js';
import { LIMITE_COMENTARIO, sanearTexto } from '../domain/saneador-texto.js';
import { esTipoDano } from '../domain/tipos-dano.js';
import { leerZonaObjeto } from '../domain/zona.js';
import { cargarReporteVigente, cargarServicioAutorizado, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio, type AgregadoCliente, type MarcaCliente, type ResultadoRespuesta } from './reportes.repositorio.js';

export interface EntradaRespuestaDelCliente {
  aceptar?: unknown;
  comentario?: unknown;
  marcas?: unknown;
  agregados?: unknown;
}

// Topes de lo que una sola respuesta puede traer (una petición enorme no cuesta de más ni llena la base).
const MAX_MARCAS = 100;
const MAX_AGREGADOS = 20;
// Igual que el CHECK de reportes_estado_inicial.comentario_cliente.
const LIMITE_COMENTARIO_GENERAL = 500;

// HU15 · T11 · RH15-28…32 — El CLIENTE responde el reporte: acepta (con o sin correcciones) o no está de acuerdo, en UNA sola operación atómica e
// idempotente. Puede marcar «no coincide» y comentar los hallazgos, agregar los que falten y dejar un comentario general. Para no aceptar
// debe indicar algo (si no, 400). Al tercer rechazo (límite configurable) el reporte queda escalado a administración. La hora, el usuario y
// la versión aceptada los pone la base. Todo texto se sanea. Sin @Injectable: lleva los límites como parámetro (el módulo lo arma con una fábrica).
export class ResponderReporteUseCase {
  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly limites: LimitesReporte = LIMITES_REPORTE,
  ) {}

  async execute(actor: Actor, servicioId: string, entrada: EntradaRespuestaDelCliente): Promise<ResultadoRespuesta> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'cliente');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);

    const { aceptar, comentario, marcas, agregados } = entrada ?? {};
    if (typeof aceptar !== 'boolean') throw new ErrorReporte('DATOS_INVALIDOS');
    if (comentario !== undefined && comentario !== null && typeof comentario !== 'string') throw new ErrorReporte('DATOS_INVALIDOS');
    const general = sanearTexto(comentario, LIMITE_COMENTARIO_GENERAL);

    return this.repositorio.responderReporte(reporte.id, actor.userId, {
      aceptar,
      comentario: general === '' ? null : general,
      marcas: leerMarcas(marcas),
      agregados: leerAgregados(agregados),
      maxRondas: this.limites.maxRondas,
    });
  }
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function comentarioOpcional(valor: unknown): string | null {
  if (valor !== undefined && valor !== null && typeof valor !== 'string') throw new ErrorReporte('DATOS_INVALIDOS');
  const limpio = sanearTexto(valor, LIMITE_COMENTARIO);
  return limpio === '' ? null : limpio;
}

function leerMarcas(bruto: unknown): MarcaCliente[] {
  if (bruto === undefined || bruto === null) return [];
  if (!Array.isArray(bruto) || bruto.length > MAX_MARCAS) throw new ErrorReporte('DATOS_INVALIDOS');
  return bruto.map((m) => {
    if (!esObjeto(m) || typeof m.hallazgoId !== 'string' || m.hallazgoId === '' || m.hallazgoId.length > 64) throw new ErrorReporte('DATOS_INVALIDOS');
    if (m.noCoincide !== undefined && typeof m.noCoincide !== 'boolean') throw new ErrorReporte('DATOS_INVALIDOS');
    return { hallazgoId: m.hallazgoId, noCoincide: m.noCoincide ?? false, comentario: comentarioOpcional(m.comentario) };
  });
}

function leerAgregados(bruto: unknown): AgregadoCliente[] {
  if (bruto === undefined || bruto === null) return [];
  if (!Array.isArray(bruto) || bruto.length > MAX_AGREGADOS) throw new ErrorReporte('DATOS_INVALIDOS');
  return bruto.map((a) => {
    if (!esObjeto(a) || typeof a.fotoId !== 'string' || a.fotoId === '' || a.fotoId.length > 64 || !esTipoDano(a.tipo)) throw new ErrorReporte('DATOS_INVALIDOS');
    const zona = leerZonaObjeto(a.zona);
    if (zona === 'invalida') throw new ErrorReporte('DATOS_INVALIDOS');
    return { fotoId: a.fotoId, tipo: a.tipo, zona, comentario: comentarioOpcional(a.comentario) };
  });
}
