import { Injectable } from '@nestjs/common';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { DetectorDanos } from './detector-danos.js';
import { ErrorReporte } from './errores-reporte.js';
import { ColaAnalisis } from './procesador-reportes.service.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

// HU15 · T10 · RH15-01, RH15-02, RH15-53 — Crea (o retoma) el reporte de estado inicial. Es una llamada PROPIA de HU15, idempotente: no cambia la
// lógica de HU13 (el cierre de la inspección no llama a HU15). Solo el conductor asignado, con el servicio en `inspeccion_inicial` y la
// inspección cerrada. Con la IA encendida el reporte nace «generando» y se encola el análisis (sin esperarlo); con la IA apagada nace
// «borrador_manual» y no se encola nada. Repetirla no crea ni cobra otro análisis: la clave única de la base lo impide.
@Injectable()
export class CrearReporteUseCase {
  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly detector: DetectorDanos,
    private readonly cola: ColaAnalisis,
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<{ reporteId: string; creado: boolean }> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    if (servicio.estado !== 'inspeccion_inicial') throw new ErrorReporte('ESTADO_SERVICIO_INVALIDO');

    const inspeccion = await this.repositorio.obtenerInspeccionInicial(servicioId);
    if (!inspeccion || inspeccion.estado !== 'cerrada') throw new ErrorReporte('INSPECCION_SIN_CERRAR');

    const { reporte, creado } = await this.repositorio.crearReporte(inspeccion.id, this.detector.activo);
    // Un reporte que ya salió de «generando» no se vuelve a encolar. Encolar uno que sigue generándose es solo retomarlo: el reclamo de la
    // base impide que dos procesos lo cobren, y los reintentos y los topes acotan el gasto.
    if (reporte.estado === 'generando') this.cola.encolar(reporte.id);
    return { reporteId: reporte.id, creado };
  }
}
