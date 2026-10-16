import { ConflictException } from '@nestjs/common';
import type { ContextoTransicion, PrecondicionTransicion } from '../../servicios/application/precondiciones-transicion.js';
import { MSG_REPORTE_NO_ACEPTADO } from '../../servicios/domain/mensajes-transicion.js';
import type { ReportesRepositorio } from '../application/reportes.repositorio.js';

// HU15 · T17 · RH15-43, RH15-44, RH15-46 — Candado hacia `en_camino_lavadero` EN EL BACKEND (capa 1): el conductor no lleva el vehículo al lavadero sin
// un reporte de estado inicial ACEPTADO por el cliente. Es una precondición del gancho que HU09 dejó para esto (`PRECONDICIONES_TRANSICION`), así
// que HU09 no cambia su matriz ni su lógica. La capa 2 es el bloque ES424 de la migración C dentro de `cambiar_estado_servicio`, en la base.
//
//  · SOLO el rol `conductor` (el único que entra a ese estado desde `inspeccion_inicial` sin motivo). El administrador conserva su transición con
//    motivo (≥ 10 caracteres, queda en el historial): es la salida cuando el cliente no responde. «sistema» no se afecta;
//  · se mira el reporte VIGENTE del servicio: «aceptado» es terminal y nunca se reemplaza, así que si el vigente está aceptado, lo está;
//  · FALLA CERRADO: si no se puede comprobar (la base falla), el error se propaga y la transición no ocurre;
//  · límite documentado por HU09: se comprueba ANTES de llamar a la base, así que no es atómico con la transición; por eso existe la capa 2.
export class PrecondicionReporteAceptado implements PrecondicionTransicion {
  readonly destino = 'en_camino_lavadero' as const;

  constructor(private readonly reportes: Pick<ReportesRepositorio, 'obtenerReporteVigente'>) {}

  async verificar(contexto: ContextoTransicion): Promise<void> {
    if (contexto.rol !== 'conductor') return;
    const reporte = await this.reportes.obtenerReporteVigente(contexto.servicioId);
    if (reporte?.estado !== 'aceptado') throw new ConflictException(MSG_REPORTE_NO_ACEPTADO);
  }
}
