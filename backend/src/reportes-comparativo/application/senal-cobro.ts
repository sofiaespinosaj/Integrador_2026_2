import { puedeVerElCliente, type EstadoComparativo } from '../domain/estados.js';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { ComparativosRepositorio, type SenalCobro } from './comparativos.repositorio.js';

// HU19 · T54 · RH19-54, D17, CA 37 — El contrato con HU21 (design §12). HU19 NO implementa nada de pago: deja una señal de solo lectura para que HU21 (Natalia)
// habilite el cobro. `cobroHabilitado` es ESTRICTO: el reporte está validado por el cliente o resuelto por el administrador Y el vehículo fue entregado
// (`vehiculo_entregado` o `servicio_finalizado`). `entregadoPorBypass` es informativo (el administrador entregó con motivo): NO cambia el cobro; HU21 decide cómo tratarlo.
// Los estados terminales no cambian una vez alcanzados, así que HU21 puede cachearlos.
export type { SenalCobro } from './comparativos.repositorio.js';

// Clase abstracta exportada por el módulo: HU21 la inyecta sin importar el repositorio ni la base.
export abstract class SenalCobroHu19 {
  abstract obtener(servicioId: string): Promise<SenalCobro>;
}

// Implementación sobre `hu19_senal_cobro` (a través del repositorio). Un servicio inexistente o sin reporte da «sin_reporte» y cobro deshabilitado; nunca un error.
export class SenalCobroSql extends SenalCobroHu19 {
  constructor(private readonly repositorio: ComparativosRepositorio) {
    super();
  }

  obtener(servicioId: string): Promise<SenalCobro> {
    return this.repositorio.obtenerSenalCobro(servicioId);
  }
}

export interface EstadoParaPantalla {
  estado: EstadoComparativo | 'sin_reporte';
  cobroHabilitado: boolean;
  entregadoPorBypass: boolean | null;
  validadoAt: string | null;
}

// GET …/reporte-comparativo/estado: lo justo para pintar pantallas (el botón de entrega del conductor, el aviso del cliente), sin datos del reporte. Lo ven el conductor
// asignado, el cliente dueño y el administrador; un ajeno o un servicio inexistente reciben el MISMO 404. Al CLIENTE un reporte en generación o en borrador le aparece
// como «sin_reporte»: para él todavía no existe (RH19-40).
export class ObtenerEstadoReporteUseCase {
  constructor(private readonly repositorio: ComparativosRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<EstadoParaPantalla> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'lectura');
    const senal = await this.repositorio.obtenerSenalCobro(servicioId);
    const oculto = actor.rol === 'cliente' && senal.reporteEstado !== 'sin_reporte' && !puedeVerElCliente(senal.reporteEstado);
    return {
      estado: oculto ? 'sin_reporte' : senal.reporteEstado,
      cobroHabilitado: senal.cobroHabilitado,
      entregadoPorBypass: senal.entregadoPorBypass,
      validadoAt: senal.reporteResueltoAt === null ? null : senal.reporteResueltoAt.toISOString(),
    };
  }
}
