import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { evaluarCancelacion, MSG_NO_CANCELABLE_ESTADO } from '../domain/reglas-acciones.js';
import { Reloj } from '../domain/reloj.js';
import type { ServicioDetalle } from '../domain/servicio.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { conAcciones, MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';

// HU06 (ampliación) — Cancela un servicio del cliente. NO exige la identidad verificada (basta el perfil de
// cliente): una persona siempre debe poder cancelar lo suyo. La regla de si se puede (estado y plazo) es
// `evaluarCancelacion`; aquí solo se aplica. Reintento seguro: un servicio ya cancelado devuelve 200 sin
// escribir nada.
@Injectable()
export class CancelarServicioUseCase {
  private readonly logger = new Logger(CancelarServicioUseCase.name);

  constructor(
    private readonly repositorio: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, id: string): Promise<ServicioDetalle> {
    // 1. Cliente de la sesión (sin exigir identidad verificada).
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    // 2. El servicio es del cliente (uno ajeno y uno inexistente dan el mismo 404).
    const servicio = await this.repositorio.buscarDetalle(id, cliente.id);
    if (!servicio) throw new NotFoundException(MSG_NO_ENCONTRADO);

    // 3. Reintento: ya estaba cancelado → el mismo servicio, sin escribir ni duplicar el historial.
    const ahora = this.reloj.ahora();
    if (servicio.estado === 'cancelado') return conAcciones(servicio, ahora);

    // 4. ¿Se puede cancelar? (estado y plazo, con el reloj del servidor).
    const decision = evaluarCancelacion(servicio, ahora);
    if (!decision.permitido) throw new ConflictException(decision.motivo);

    // 5. UPDATE atómico: solo si sigue en «solicitado». Cero filas = otro proceso lo cambió entre medias.
    const cancelado = await this.repositorio.cancelar({ id, clienteId: cliente.id, userId, ahora });
    if (cancelado) {
      this.logger.log(`Servicio ${id} cancelado por el cliente ${cliente.id}`);
      return conAcciones(cancelado, ahora);
    }

    // La otra petición pudo ser este mismo reintento: si ya está cancelado, es un éxito.
    const actual = await this.repositorio.buscarDetalle(id, cliente.id);
    if (actual?.estado === 'cancelado') return conAcciones(actual, ahora);
    throw new ConflictException(MSG_NO_CANCELABLE_ESTADO);
  }
}
