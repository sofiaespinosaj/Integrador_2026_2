import { sanearTexto } from '../../reportes-inicial/domain/saneador-texto.js';
import { puedeVerElCliente } from '../domain/estados.js';
import {
  notificacionComparativoDesacuerdo,
  notificacionComparativoResueltoParaCliente,
  notificacionComparativoResueltoParaConductor,
  notificacionComparativoValidado,
} from '../domain/notificaciones.js';
import { cargarReporteDelServicio, cargarServicioAutorizado, type Actor } from './acceso.js';
import type { ComparativosRepositorio, DecisionCliente, MarcaCliente, ResultadoRespuesta, ResultadoResolucion } from './comparativos.repositorio.js';
import { ErrorComparativo } from './errores-comparativo.js';
import { NotificadorComparativo, NotificadorComparativoNulo, notificarSinFallar } from './notificador-comparativo.js';

// HU19 · T53 · RH19-45 a RH19-48, CA 28 a 31 — El cliente RESPONDE el reporte comparativo (valida, con o sin observaciones, o no está de acuerdo) y el administrador RESUELVE
// un desacuerdo. Cada uno aplica primero la tabla de acceso (ajeno → 404, rol equivocado → 403) y después las reglas de entrada (400) y de estado (409); las reglas de
// fondo las repite la base (hu19_responder_reporte, hu19_resolver_desacuerdo). Los textos libres se sanean aquí y se vuelven a limitar en la base. Las notificaciones se
// piden DESPUÉS de que la operación quedó hecha y NUNCA la hacen fallar.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE_COMENTARIO_REPORTE = 500;
const LIMITE_COMENTARIO_MARCA = 280;
const MAX_MARCAS = 50;
const LIMITE_MOTIVO = 500;
const MIN_MOTIVO = 10;
const invalido = () => new ErrorComparativo('DATOS_INVALIDOS');

export interface EntradaRespuesta {
  decision?: unknown;
  comentario?: unknown;
  marcas?: unknown;
}

export interface ResultadoResponder {
  estado: ResultadoRespuesta['estado'];
  repetida: boolean;
  conObservaciones: boolean;
}

function decisionValida(valor: unknown): DecisionCliente {
  if (valor !== 'validar' && valor !== 'desacuerdo') throw invalido();
  return valor;
}

// Comentario general: opcional, texto, saneado y recortado a 500. «Vacío tras sanear» = sin comentario.
function comentarioDelReporte(valor: unknown): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw invalido();
  const limpio = sanearTexto(valor, LIMITE_COMENTARIO_REPORTE);
  return limpio === '' ? null : limpio;
}

// Marcas: un arreglo (≤ 50) de { diferenciaId: uuid, comentario?: texto ≤ 280 }, sin repetir diferencia.
function marcasValidas(valor: unknown): MarcaCliente[] {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor) || valor.length > MAX_MARCAS) throw invalido();
  const vistas = new Set<string>();
  return valor.map((m: unknown) => {
    if (typeof m !== 'object' || m === null || Array.isArray(m)) throw invalido();
    const { diferenciaId, comentario } = m as { diferenciaId?: unknown; comentario?: unknown };
    if (typeof diferenciaId !== 'string' || !UUID.test(diferenciaId)) throw invalido();
    const id = diferenciaId.toLowerCase();
    if (vistas.has(id)) throw invalido();
    vistas.add(id);
    if (comentario !== undefined && comentario !== null && typeof comentario !== 'string') throw invalido();
    const texto = typeof comentario === 'string' ? sanearTexto(comentario, LIMITE_COMENTARIO_MARCA) : '';
    return { diferenciaId: id, comentario: texto === '' ? null : texto };
  });
}

export class ResponderReporteUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly notificador: NotificadorComparativo = new NotificadorComparativoNulo(),
  ) {}

  async execute(actor: Actor, servicioId: string, entrada: EntradaRespuesta): Promise<ResultadoResponder> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'cliente');
    const decision = decisionValida(entrada.decision);
    const comentario = comentarioDelReporte(entrada.comentario);
    const marcas = marcasValidas(entrada.marcas);
    if (decision === 'desacuerdo' && comentario === null) throw new ErrorComparativo('DESACUERDO_SIN_COMENTARIO');

    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    // El cliente solo ve el reporte desde que el conductor lo confirma: antes, para él no existe.
    if (!puedeVerElCliente(reporte.estado)) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');

    const resultado = await this.repositorio.responderReporte(reporte.id, actor.userId, decision, comentario, marcas);
    if (!resultado.repetida && servicio.conductorUserId) {
      const contenido = decision === 'validar' ? notificacionComparativoValidado(servicioId, resultado.conObservaciones === true) : notificacionComparativoDesacuerdo(servicioId);
      await notificarSinFallar(this.notificador, { ...contenido, userId: servicio.conductorUserId, servicioId });
    }
    return { estado: resultado.estado, repetida: resultado.repetida, conObservaciones: resultado.conObservaciones === true };
  }
}

export interface EntradaResolucion {
  motivo?: unknown;
}

export class ResolverDesacuerdoUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly notificador: NotificadorComparativo = new NotificadorComparativoNulo(),
  ) {}

  async execute(actor: Actor, servicioId: string, entrada: EntradaResolucion): Promise<ResultadoResolucion> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'admin');
    if (entrada.motivo !== undefined && entrada.motivo !== null && typeof entrada.motivo !== 'string') throw invalido();
    const motivo = sanearTexto(entrada.motivo ?? '', LIMITE_MOTIVO);
    if (Array.from(motivo).length < MIN_MOTIVO) throw new ErrorComparativo('MOTIVO_CORTO');

    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    if (reporte.estado !== 'con_desacuerdo' && reporte.estado !== 'resuelto_admin') throw new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');

    let resultado: ResultadoResolucion;
    try {
      resultado = await this.repositorio.resolverDesacuerdo(reporte.id, actor.userId, motivo);
    } catch (e) {
      // La base responde «decisión ya registrada» (H1910) también cuando el actor no existe como administrador: aquí eso es un 403.
      if (e instanceof ErrorComparativo && e.code === 'DECISION_YA_REGISTRADA') throw new ErrorComparativo('PROHIBIDO');
      throw e;
    }
    if (!resultado.repetida) {
      if (servicio.clienteUserId) await notificarSinFallar(this.notificador, { ...notificacionComparativoResueltoParaCliente(servicioId), userId: servicio.clienteUserId, servicioId });
      if (servicio.conductorUserId) await notificarSinFallar(this.notificador, { ...notificacionComparativoResueltoParaConductor(servicioId), userId: servicio.conductorUserId, servicioId });
    }
    return resultado;
  }
}
