import { ConflictException } from '@nestjs/common';
import type { ContextoTransicion, PrecondicionTransicion } from '../../servicios/application/precondiciones-transicion.js';
import { MSG_REPORTE_COMPARATIVO_NO_VALIDADO } from '../../servicios/domain/mensajes-transicion.js';
import { habilitaEntrega } from '../domain/estados.js';
import { ComparativosRepositorio } from '../application/comparativos.repositorio.js';

// HU19 · T55 · RH19-50 a RH19-54, CA 33 — Candado hacia `vehiculo_entregado` EN EL BACKEND (capa 1): el conductor no entrega el vehículo sin el reporte comparativo VALIDADO
// por el cliente o RESUELTO por el administrador. Es una precondición del gancho que HU09 dejó (`PRECONDICIONES_TRANSICION`), igual que las de HU15 y HU18, así que la
// matriz de HU09 no cambia. La capa 2 es el bloque ES426 de la migración E dentro de `cambiar_estado_servicio`, en la base.
//
//  · SOLO el rol `conductor`. El administrador conserva su transición con motivo (≥ 10 caracteres, queda en el historial): es la salida cuando el cliente no responde o
//    no hay reporte (y HU21 puede ver `entregadoPorBypass`). «sistema» no se afecta;
//  · FALLA CERRADO: sin reporte, en generación, en borrador, confirmado o con desacuerdo ⇒ 409; si no se puede comprobar (la base falla), también 409 y la transición no
//    ocurre. El motivo del fallo no se muestra: puede traer datos;
//  · límite documentado por HU09: se comprueba ANTES de llamar a la base, así que no es atómico con la transición; por eso existe la capa 2.
export class PrecondicionReporteComparativoValidado implements PrecondicionTransicion {
  readonly destino = 'vehiculo_entregado' as const;

  constructor(private readonly repositorio: Pick<ComparativosRepositorio, 'obtenerReporteDeServicio'>) {}

  async verificar(contexto: ContextoTransicion): Promise<void> {
    if (contexto.rol !== 'conductor') return;
    let validado = false;
    try {
      const reporte = await this.repositorio.obtenerReporteDeServicio(contexto.servicioId);
      validado = reporte !== null && habilitaEntrega(reporte.estado);
    } catch {
      validado = false;
    }
    if (!validado) throw new ConflictException(MSG_REPORTE_COMPARATIVO_NO_VALIDADO);
  }
}
