import { LIMITES_REPORTE, type LimitesReporte } from '../domain/limites.js';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ColaAnalisis } from './procesador-reportes.service.js';
import { ReportesRepositorio } from './reportes.repositorio.js';
import { construirVista, type VistaNoDisponible, type VistaReporte } from './vista-reporte.js';

// HU15 · T11 · RH15-27, RH15-38, RH15-50 — Lee el reporte VIGENTE del servicio, recortado según el rol (ver vista-reporte.ts). Lo pueden leer el
// conductor asignado, el cliente dueño y el administrador. Para el cliente, «sin reporte» y «reporte que todavía no se le envió» responden
// lo mismo ({ disponible: false }) para no revelar los borradores. Para el conductor y el administrador, sin reporte es un 404.
//
// Barrido al leer: si quien lee es el conductor y el reporte sigue «generando» sin un reclamo vigente (se cayó el proceso, o el reclamo
// caducó), se retoma el análisis. El reclamo de la base impide que dos procesos lo cobren, y los intentos y los topes acotan el gasto.
// Sin @Injectable: lleva el reloj y los límites como parámetros; el módulo lo arma con una fábrica.
export class ObtenerReporteUseCase {
  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly cola: ColaAnalisis,
    private readonly limites: LimitesReporte = LIMITES_REPORTE,
    // La hora del SERVIDOR (nunca la del teléfono).
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaReporte | VistaNoDisponible> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'lectura');
    const reporte = await this.repositorio.obtenerReporteVigente(servicioId);
    if (!reporte) {
      if (actor.rol === 'cliente') return { disponible: false };
      throw new ErrorReporte('REPORTE_NO_ENCONTRADO');
    }

    const ahora = this.ahora();
    if (actor.rol === 'conductor' && reporte.estado === 'generando') {
      const sinReclamoVigente = reporte.reclamadoAt === null || ahora.getTime() - reporte.reclamadoAt.getTime() > this.limites.leaseSegundos * 1000;
      if (sinReclamoVigente) this.cola.encolar(reporte.id);
    }

    const [hallazgos, fotos, versiones] = await Promise.all([
      this.repositorio.listarHallazgos(reporte.id),
      this.repositorio.listarFotosConfirmadas(reporte.inspeccionId),
      reporte.version > 1 && actor.rol !== 'cliente' ? this.repositorio.listarReportesDeInspeccion(reporte.inspeccionId) : Promise.resolve([]),
    ]);
    const anterior = versiones.find((v) => v.version === reporte.version - 1) ?? null;
    return construirVista({ rol: actor.rol, reporte, hallazgos, fotos, anterior, ahora, limites: this.limites });
  }
}
