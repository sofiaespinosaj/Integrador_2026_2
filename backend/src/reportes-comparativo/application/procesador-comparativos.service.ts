import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { LectorFotos } from '../../reportes-inicial/application/lector-fotos.js';
import type { LimitesComparativo } from '../domain/limites.js';
import { puedeLlamar } from '../domain/limites.js';
import { MAX_DIFERENCIAS_POR_REPORTE, validarSalidaComparativo } from '../domain/validador-salida.js';
import { ComparadorEstadoVehiculo, type CausaFalloComparador } from './comparador-estado-vehiculo.js';
import { ComparativosRepositorio, type MotivoManual } from './comparativos.repositorio.js';

// HU19 · T30 · RH19-05 a RH19-08, RH19-18 — Procesador del análisis: toma un reporte «generando», compara CADA ángulo comparable (un par de fotos por llamada)
// y lo deja en borrador_ia (parcial si algún ángulo falló) o en borrador_manual si la IA no puede. El servicio NUNCA se bloquea por la IA.
//
//  · Sin Redis ni cola externa: la coordinación es la base. El reporte se RECLAMA con una actualización condicional (hu19_reclamar_reporte): si dos procesos
//    o dos instancias compiten, solo uno gana y solo uno llama al proveedor (y cobra).
//  · Un intento por ángulo en cada corrida. Si alguno falla, la corrida libera el reclamo y termina («reintentar»): el siguiente barrido retoma SOLO los
//    ángulos pendientes. En la última corrida (intentos agotados) los que siguen sin analizarse quedan «fallidos» y el conductor los resuelve a mano.
//  · La corrida se detiene a tiempo (80 % del vencimiento del reclamo) para que otra instancia no la pise.
//  · Tope de costo antes de cada llamada (estimado de peor caso + lo ya gastado de verdad). Al superarlo no se llama más.
//  · Como mucho `concurrenciaMaxima` análisis a la vez en esta instancia; entre instancias manda el reclamo de la base.
//  · Privacidad: solo se registran CÓDIGOS (nunca ids, rutas, fotos, la llave ni la respuesta del modelo).
export interface ConfiguracionProcesadorComparativos {
  limites: LimitesComparativo;
  // Versión del prompt fijo del servidor; queda guardada en el reporte.
  versionPrompt: string;
}

// 'terminado' = quedó en borrador_ia · 'manual' = quedó en borrador_manual · 'reintentar' = falló algo y quedan intentos (lo retoma un barrido)
// 'no_reclamado' = lo procesa otro · 'ignorado' = no existe o ya no se genera.
export type ResultadoProcesamientoComparativo = 'terminado' | 'manual' | 'reintentar' | 'no_reclamado' | 'ignorado';

// Lo que usan los casos de uso para disparar el análisis sin conocer al procesador.
export abstract class ColaComparativos {
  abstract encolar(reporteId: string): void;
}

const MOTIVO_POR_CAUSA: Record<Exclude<CausaFalloComparador, 'apagado'>, MotivoManual> = {
  tiempo_agotado: 'tiempo_agotado',
  respuesta_vacia: 'salida_invalida',
  error_proveedor: 'fallo_proveedor',
  limite_tasa: 'fallo_proveedor',
};

// Los tokens que informa el proveedor son un dato externo: solo se aceptan enteros no negativos.
const tokensSeguros = (tokens: unknown): number => (typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? Math.floor(tokens) : 0);

export class ProcesadorComparativos extends ColaComparativos {
  private readonly enCurso = new Map<string, Promise<void>>();
  private activos = 0;
  private readonly esperando: Array<() => void> = [];

  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly comparador: ComparadorEstadoVehiculo,
    private readonly lector: LectorFotos,
    private readonly config: ConfiguracionProcesadorComparativos,
    private readonly logger: Pick<Logger, 'warn'> = new Logger(ProcesadorComparativos.name),
    private readonly ahora: () => number = Date.now,
  ) {
    super();
  }

  // Dispara el análisis sin esperar. Un mismo reporte no se procesa dos veces a la vez en este proceso.
  encolar(reporteId: string): void {
    if (this.enCurso.has(reporteId)) return;
    const tarea = this.ejecutarConCupo(reporteId)
      .catch(() => this.logger.warn('COMPARATIVO_PROCESAMIENTO_FALLIDO'))
      .finally(() => this.enCurso.delete(reporteId));
    this.enCurso.set(reporteId, tarea);
  }

  // Espera a que terminen todos los análisis encolados (para pruebas y para apagar con orden).
  async esperarTodo(): Promise<void> {
    while (this.enCurso.size > 0) await Promise.all(this.enCurso.values());
  }

  // Barrido: retoma los reportes «generando» sin reclamo vigente (al arrancar el backend y en cada pasada). Devuelve cuántos encoló.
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

  private terminar(reporteId: string, motivoManual: MotivoManual | null): Promise<{ estado: string; repetida: boolean }> {
    const { identidad } = this.comparador;
    return this.repositorio.terminarAnalisis(reporteId, { proveedor: identidad.proveedor, modelo: identidad.modelo, versionPrompt: this.config.versionPrompt, motivoManual });
  }

  // Una corrida completa sobre un reporte. Pública para poder probarla sin la cola.
  async procesar(reporteId: string): Promise<ResultadoProcesamientoComparativo> {
    const { limites } = this.config;
    const inicial = await this.repositorio.obtenerReporte(reporteId);
    if (!inicial || inicial.estado !== 'generando') return 'ignorado';

    // Apagado: nunca se llama a nadie (RH19-08).
    if (!this.comparador.activo) {
      await this.terminar(reporteId, 'ia_apagada');
      return 'manual';
    }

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

  private async analizar(reporteId: string, intentos: number): Promise<ResultadoProcesamientoComparativo> {
    const { limites } = this.config;
    const inicio = this.ahora();
    const tiempoMaximo = limites.leaseSegundos * 1000 * 0.8;

    const [angulos, pares, reporteInicial] = await Promise.all([
      this.repositorio.listarAngulos(reporteId),
      this.repositorio.paresDelReporte(reporteId),
      this.repositorio.obtenerReporte(reporteId),
    ]);
    if (!reporteInicial) return 'ignorado';
    const paresPorAngulo = new Map(pares.map((p) => [p.angulo, p]));
    const pendientes = angulos.filter((a) => a.resultado === 'comparable' && a.estadoIa === 'pendiente');

    let consumo = { llamadas: reporteInicial.llamadas, tokens: reporteInicial.tokens };
    let diferenciasIa = (await this.repositorio.listarDiferencias(reporteId)).filter((d) => d.origen === 'ia').length;
    let fallaron = 0;
    let motivoUltimoFallo: MotivoManual = 'fallo_proveedor';
    let topeAlcanzado = false;

    for (const angulo of pendientes) {
      // Nunca se pasa del tiempo del reclamo: se libera y otro barrido continúa.
      if (this.ahora() - inicio > tiempoMaximo) {
        await this.repositorio.liberarReclamo(reporteId);
        return 'reintentar';
      }
      if (!puedeLlamar(consumo, limites).permitido) {
        topeAlcanzado = true;
        break;
      }
      const par = paresPorAngulo.get(angulo.angulo);
      if (!par) {
        fallaron += 1;
        continue;
      }

      let jpegInicial: Buffer;
      let jpegFinal: Buffer;
      try {
        [jpegInicial, jpegFinal] = await Promise.all([this.lector.leer(par.rutaInicial), this.lector.leer(par.rutaFinal)]);
      } catch {
        // No se pudo leer una foto: el intento falla SIN llamar al proveedor ni gastar nada.
        this.logger.warn('COMPARATIVO_FOTO_NO_LEIDA');
        fallaron += 1;
        continue;
      }

      const salida = await this.comparador.comparar({ par: { inicial: jpegInicial, final: jpegFinal }, versionPrompt: this.config.versionPrompt });
      const tokens = tokensSeguros(salida.tokens);
      if (!salida.ok) {
        // La llamada también cuesta (aunque haya fallado): se suma al consumo para respetar el tope.
        await this.repositorio.sumarConsumo(reporteId, { llamadas: 1, tokens });
        consumo = { llamadas: consumo.llamadas + 1, tokens: consumo.tokens + tokens };
        fallaron += 1;
        if (salida.causa !== 'apagado') motivoUltimoFallo = MOTIVO_POR_CAUSA[salida.causa];
        continue;
      }

      const validado = validarSalidaComparativo(salida.textoRespuesta, { cupoReporte: Math.max(0, MAX_DIFERENCIAS_POR_REPORTE - diferenciasIa) });
      if (!validado.ok) {
        await this.repositorio.sumarConsumo(reporteId, { llamadas: 1, tokens });
        consumo = { llamadas: consumo.llamadas + 1, tokens: consumo.tokens + tokens };
        fallaron += 1;
        motivoUltimoFallo = 'salida_invalida';
        continue;
      }

      // Solo se guarda un hash de la respuesta (trazabilidad); la respuesta cruda no se conserva.
      const hash = createHash('sha256').update(salida.textoRespuesta).digest('hex');
      await this.repositorio.registrarAngulo(
        reporteId,
        angulo.angulo,
        validado.diferencias.map((d) => ({ tipo: d.tipo, confianza: d.confianza, descripcion: d.descripcion })),
        { llamadas: 1, tokens },
        hash,
      );
      consumo = { llamadas: consumo.llamadas + 1, tokens: consumo.tokens + tokens };
      diferenciasIa += validado.diferencias.length;
    }

    // Fallos con intentos disponibles: libera el reclamo; el siguiente barrido retoma solo lo que falta.
    if (fallaron > 0 && !topeAlcanzado && intentos < limites.maxIntentos) {
      await this.repositorio.liberarReclamo(reporteId);
      return 'reintentar';
    }

    // Última corrida (o tope de costo): lo que no se analizó queda «fallido» y se termina el análisis.
    const restantes = (await this.repositorio.listarAngulos(reporteId)).filter((a) => a.resultado === 'comparable' && a.estadoIa === 'pendiente');
    for (const a of restantes) await this.repositorio.fallarAngulo(reporteId, a.angulo, { llamadas: 0, tokens: 0 });
    const hayAnalizados = (await this.repositorio.listarAngulos(reporteId)).some((a) => a.estadoIa === 'analizado');
    const motivo: MotivoManual | null = hayAnalizados ? null : topeAlcanzado ? 'tope_excedido' : motivoUltimoFallo;
    if (motivo !== null) this.logger.warn(`COMPARATIVO_A_MANUAL motivo=${motivo}`);
    const fin = await this.terminar(reporteId, motivo);
    return fin.estado === 'borrador_manual' ? 'manual' : 'terminado';
  }
}

