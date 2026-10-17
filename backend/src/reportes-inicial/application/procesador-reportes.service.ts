import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { LimitesReporte } from '../domain/limites.js';
import { puedeLlamar } from '../domain/limites.js';
import { construirLotes } from '../domain/lotes.js';
import { MAX_HALLAZGOS_POR_REPORTE, validarSalida } from '../domain/validador-salida.js';
import { DetectorDanos, type CausaFalloDetector, type SalidaDetector } from './detector-danos.js';
import { LectorFotos } from './lector-fotos.js';
import { ReportesRepositorio, type MotivoManual } from './reportes.repositorio.js';

// HU15 · T09 — Procesador del análisis (RH15-04…RH15-10, RH15-53, RH15-55). Toma un reporte «generando», lo analiza por lotes con el detector y lo
// deja en borrador_ia, o en borrador_manual si la IA no puede. El servicio NUNCA se bloquea por la IA.
//
//  · Sin Redis ni cola externa: la coordinación es la base. El reporte se RECLAMA con una actualización condicional (hu15_reclamar_reporte):
//    si dos procesos o dos instancias compiten, solo uno gana y solo uno llama al proveedor (y cobra).
//  · Por lotes de ≤ 5 fotos, en el orden de la plantilla. `lotes_completados` hace que un reintento retome SOLO los lotes que faltan.
//  · Tope de costo antes de cada llamada (estimado de peor caso + lo ya gastado de verdad) y alerta mensual antes de empezar.
//  · Un lote que falla libera el reclamo y la corrida termina («reintentar»): lo retoma el siguiente barrido (al arrancar y al leer el reporte).
//    Al agotar los intentos, el reporte pasa a modo manual conservando lo ya detectado.
//  · Como mucho `concurrenciaMaxima` análisis a la vez en esta instancia; entre instancias manda el reclamo de la base.
//  · Solo se registran CÓDIGOS (nunca ids, rutas, fotos, la llave ni la respuesta del modelo).
export interface ConfiguracionProcesador {
  limites: LimitesReporte;
  // Versión del prompt fijo del servidor; queda guardada en el reporte.
  versionPrompt: string;
  // Alerta mensual: sin AMBOS valores no hay alerta. El precio es una estimación conservadora de un solo valor (US$ por millón de tokens).
  alertaMensualUsd?: number;
  precioUsdPorMillon?: number;
}

// 'terminado' = quedó en borrador_ia · 'manual' = quedó en borrador_manual · 'reintentar' = falló un lote y quedan intentos (lo retoma un barrido)
// 'no_reclamado' = lo procesa otro · 'ignorado' = no existe o ya no se genera.
export type ResultadoProcesamiento = 'terminado' | 'manual' | 'reintentar' | 'no_reclamado' | 'ignorado';

// Lo que usan los casos de uso para disparar el análisis sin conocer al procesador.
export abstract class ColaAnalisis {
  abstract encolar(reporteId: string): void;
}

const MOTIVO_POR_CAUSA: Record<Exclude<CausaFalloDetector, 'apagado'>, MotivoManual> = {
  tiempo_agotado: 'tiempo_agotado',
  respuesta_vacia: 'salida_invalida',
  error_proveedor: 'fallo_proveedor',
  limite_tasa: 'fallo_proveedor',
};

// Los tokens que informa el proveedor son un dato externo: solo se aceptan enteros no negativos.
const tokensSeguros = (tokens: unknown): number => (typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? Math.floor(tokens) : 0);

export class ProcesadorReportes extends ColaAnalisis {
  private readonly enCurso = new Map<string, Promise<void>>();
  private activos = 0;
  private readonly esperando: Array<() => void> = [];

  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly detector: DetectorDanos,
    private readonly lector: LectorFotos,
    private readonly config: ConfiguracionProcesador,
    private readonly logger: Pick<Logger, 'warn'> = new Logger(ProcesadorReportes.name),
  ) {
    super();
  }

  // Dispara el análisis sin esperar. Un mismo reporte no se procesa dos veces a la vez en este proceso.
  encolar(reporteId: string): void {
    if (this.enCurso.has(reporteId)) return;
    const tarea = this.ejecutarConCupo(reporteId)
      .catch(() => this.logger.warn('REPORTE_PROCESAMIENTO_FALLIDO'))
      .finally(() => this.enCurso.delete(reporteId));
    this.enCurso.set(reporteId, tarea);
  }

  // Espera a que terminen todos los análisis encolados (para pruebas y para apagar con orden).
  async esperarTodo(): Promise<void> {
    while (this.enCurso.size > 0) await Promise.all(this.enCurso.values());
  }

  // Barrido: retoma los reportes «generando» sin reclamo vigente (al arrancar el backend y al leer un reporte). Devuelve cuántos encoló.
  async reanudarPendientes(): Promise<number> {
    const ids = await this.repositorio.listarGenerandoReclamables(this.config.limites.leaseSegundos);
    for (const id of ids) this.encolar(id);
    return ids.length;
  }

  private async ejecutarConCupo(reporteId: string): Promise<void> {
    await this.adquirir();
    try {
      await this.procesar(reporteId);
    } finally {
      this.liberar();
    }
  }

  private async adquirir(): Promise<void> {
    if (this.activos < this.config.limites.concurrenciaMaxima) {
      this.activos += 1;
      return;
    }
    // El cupo se entrega directamente al siguiente de la fila (sin bajar y volver a subir el contador).
    await new Promise<void>((entrar) => this.esperando.push(entrar));
  }

  private liberar(): void {
    const siguiente = this.esperando.shift();
    if (siguiente) siguiente();
    else this.activos -= 1;
  }

  // Una corrida completa sobre un reporte. Pública para poder probarla sin la cola.
  async procesar(reporteId: string): Promise<ResultadoProcesamiento> {
    const { limites } = this.config;
    const inicial = await this.repositorio.obtenerReporte(reporteId);
    if (!inicial || inicial.estado !== 'generando') return 'ignorado';

    if (!this.detector.activo) return this.terminarManual(inicial.id, 'ia_apagada', false);
    if (await this.alertaMensualSuperada()) return this.terminarManual(inicial.id, 'tope_excedido', false);

    const reclamo = await this.repositorio.reclamarReporte(reporteId, limites.maxIntentos, limites.leaseSegundos);
    if (!reclamo.reclamado) {
      if (reclamo.estado === 'generando') return 'no_reclamado';
      return reclamo.estado === 'borrador_manual' ? 'manual' : 'ignorado';
    }

    try {
      return await this.analizar(reporteId, reclamo.intentos);
    } catch (error) {
      // Un error inesperado (la base, por ejemplo): se libera el reclamo para que un barrido lo retome, y se propaga.
      await this.repositorio.liberarReclamo(reporteId).catch(() => undefined);
      throw error;
    }
  }

  private async analizar(reporteId: string, intentos: number): Promise<ResultadoProcesamiento> {
    const { limites, versionPrompt } = this.config;
    const reporte = await this.repositorio.obtenerReporte(reporteId);
    if (!reporte) return 'ignorado';

    const fotos = await this.repositorio.listarFotosConfirmadas(reporte.inspeccionId);
    if (fotos.length === 0) {
      this.logger.warn('REPORTE_SIN_FOTOS');
      return this.terminarManual(reporteId, 'fallo_proveedor', false);
    }
    const rutaDe = new Map(fotos.map((f) => [f.id, f.ruta]));
    const lotes = construirLotes(fotos.map((f) => ({ fotoId: f.id, angulo: f.angulo })));

    let { llamadas, tokens, lotesCompletados: completados } = reporte;
    let hallazgosTotal = (await this.repositorio.listarHallazgos(reporteId)).length;
    const respuestas: string[] = [];

    for (const lote of lotes.slice(completados)) {
      if (!puedeLlamar({ llamadas, tokens }, lote.fotos.length, limites).permitido) {
        return this.terminarManual(reporteId, 'tope_excedido', completados > 0 || hallazgosTotal > 0);
      }

      let jpegs: Buffer[];
      try {
        jpegs = await Promise.all(lote.fotos.map((f) => this.lector.leer(rutaDe.get(f.fotoId) as string)));
      } catch {
        // No es una llamada al proveedor: no se cuenta ni se cobra.
        this.logger.warn('REPORTE_FOTO_NO_LEIDA');
        return this.cerrarIntento(reporteId, intentos, 'fallo_proveedor', completados > 0 || hallazgosTotal > 0);
      }

      let salida: SalidaDetector;
      try {
        salida = await this.detector.detectar({
          lote: lote.fotos.map((f, i) => ({ alias: f.alias, angulo: f.angulo, jpeg: jpegs[i] as Buffer })),
          versionPrompt,
        });
      } catch {
        salida = { ok: false, causa: 'error_proveedor' };
      }

      if (!salida.ok) {
        this.logger.warn(`REPORTE_DETECTOR_FALLO causa=${salida.causa}`);
        // La llamada se hizo (cuenta contra el tope) aunque no haya traído nada útil.
        const gastados = tokensSeguros(salida.tokens);
        await this.repositorio.agregarHallazgosIa(reporteId, [], { llamadas: 1, tokens: gastados, lotes: 0 });
        if (salida.causa === 'apagado') return this.terminarManual(reporteId, 'ia_apagada', completados > 0 || hallazgosTotal > 0);
        return this.cerrarIntento(reporteId, intentos, MOTIVO_POR_CAUSA[salida.causa], completados > 0 || hallazgosTotal > 0);
      }

      const gastados = tokensSeguros(salida.tokens);
      // Solo números (RH15-80): cuántos tokens gastó la llamada y, si el proveedor lo informa, cuántos eran de entrada (el prompt y las imágenes).
      this.logger.warn(salida.tokensPrompt === undefined ? `REPORTE_USO total=${gastados}` : `REPORTE_USO prompt=${salida.tokensPrompt} total=${gastados}`);
      const validado = validarSalida(
        salida.textoRespuesta,
        lote.fotos.map((f) => ({ alias: f.alias, fotoId: f.fotoId })),
        { cupoReporte: Math.max(MAX_HALLAZGOS_POR_REPORTE - hallazgosTotal, 0) },
      );
      if (!validado.ok) {
        this.logger.warn(`REPORTE_SALIDA_INVALIDA causa=${validado.fallo}`);
        await this.repositorio.agregarHallazgosIa(reporteId, [], { llamadas: 1, tokens: gastados, lotes: 0 });
        return this.cerrarIntento(reporteId, intentos, 'salida_invalida', completados > 0 || hallazgosTotal > 0);
      }
      if (validado.descartados > 0) {
        const m = validado.descartadosPorMotivo;
        this.logger.warn(`REPORTE_HALLAZGOS_DESCARTADOS n=${validado.descartados} foto=${m.foto} tipo=${m.tipo} confianza=${m.confianza} forma=${m.forma} duplicado=${m.duplicado} tope=${m.tope}`);
      }
      if (validado.ubicacionesIgnoradas > 0) this.logger.warn(`REPORTE_UBICACIONES_IGNORADAS n=${validado.ubicacionesIgnoradas}`);

      await this.repositorio.agregarHallazgosIa(
        reporteId,
        validado.hallazgos.map((h) => ({ fotoId: h.fotoId, tipo: h.tipo, zona: h.zona, confianza: h.confianza, descripcion: h.descripcion })),
        { llamadas: 1, tokens: gastados, lotes: 1 },
      );
      llamadas += 1;
      tokens += gastados;
      completados += 1;
      hallazgosTotal += validado.hallazgos.length;
      respuestas.push(salida.textoRespuesta);
    }

    // Solo el HASH de lo recibido en esta corrida (la respuesta cruda no se guarda): sirve para trazabilidad.
    const hash = respuestas.length === 0 ? null : createHash('sha256').update(respuestas.join('\n')).digest('hex');
    const { proveedor, modelo } = this.detector.identidad;
    await this.repositorio.terminarAnalisis(reporteId, { proveedor, modelo, versionPrompt, hash, motivoManual: null, parcial: false });
    return 'terminado';
  }

  // Un intento fallido: con intentos disponibles se libera el reclamo (lo retoma un barrido); si no, el reporte pasa a modo manual.
  private async cerrarIntento(reporteId: string, intentos: number, motivo: MotivoManual, parcial: boolean): Promise<ResultadoProcesamiento> {
    if (intentos >= this.config.limites.maxIntentos) return this.terminarManual(reporteId, motivo, parcial);
    await this.repositorio.liberarReclamo(reporteId);
    return 'reintentar';
  }

  private async terminarManual(reporteId: string, motivo: MotivoManual, parcial: boolean): Promise<ResultadoProcesamiento> {
    const { proveedor, modelo } = this.detector.identidad;
    await this.repositorio.terminarAnalisis(reporteId, { proveedor, modelo, versionPrompt: this.config.versionPrompt, hash: null, motivoManual: motivo, parcial });
    return 'manual';
  }

  // Gasto del mes (tokens × precio) contra el umbral. Se registra SOLO el total, nunca datos de nadie.
  private async alertaMensualSuperada(): Promise<boolean> {
    const { alertaMensualUsd, precioUsdPorMillon } = this.config;
    if (!(typeof alertaMensualUsd === 'number' && alertaMensualUsd > 0) || !(typeof precioUsdPorMillon === 'number' && precioUsdPorMillon > 0)) return false;
    const gasto = ((await this.repositorio.sumarTokensDelMes()) / 1_000_000) * precioUsdPorMillon;
    if (gasto < alertaMensualUsd) return false;
    this.logger.warn(`DANOS_ALERTA_MENSUAL gasto_usd=${gasto.toFixed(2)}`);
    return true;
  }
}
