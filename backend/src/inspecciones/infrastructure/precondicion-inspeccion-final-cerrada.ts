import { ConflictException } from '@nestjs/common';
import type { ContextoTransicion, PrecondicionTransicion } from '../../servicios/application/precondiciones-transicion.js';
import { MSG_INSPECCION_FINAL_NO_CERRADA } from '../../servicios/domain/mensajes-transicion.js';
import type { InspeccionesRepositorio } from '../application/inspecciones.repositorio.js';

// HU18 · RH18-50, RH18-52, RH18-58, D4 — Candado hacia `vehiculo_entregado` EN EL BACKEND (capa 1): el conductor no entrega el vehículo sin la
// inspección FINAL cerrada. Es una precondición del gancho que HU09 dejó (`PRECONDICIONES_TRANSICION`), igual que PrecondicionReporteAceptado de
// HU15, así que la matriz de HU09 no cambia. La capa 2 es el bloque ES425 de la migración C dentro de `cambiar_estado_servicio`, en la base.
//
//  · SOLO el rol `conductor`. El administrador conserva su transición con motivo (≥ 10 caracteres, queda en el historial): es la salida cuando
//    no se puede cerrar la final. «sistema» no se afecta;
//  · se mira la inspección de tipo FINAL del servicio; la inicial no sirve. Una final cerrada no se reabre, así que si está cerrada, lo está;
//  · FALLA CERRADO: si no se puede comprobar (la base falla), el error se propaga y la transición no ocurre;
//  · límite documentado por HU09: se comprueba ANTES de llamar a la base, así que no es atómico con la transición; por eso existe la capa 2.
export class PrecondicionInspeccionFinalCerrada implements PrecondicionTransicion {
  readonly destino = 'vehiculo_entregado' as const;

  constructor(private readonly inspecciones: Pick<InspeccionesRepositorio, 'obtenerInspeccion'>) {}

  async verificar(contexto: ContextoTransicion): Promise<void> {
    if (contexto.rol !== 'conductor') return;
    const final = await this.inspecciones.obtenerInspeccion(contexto.servicioId, 'final');
    if (final?.estado !== 'cerrada') throw new ConflictException(MSG_INSPECCION_FINAL_NO_CERRADA);
  }
}
