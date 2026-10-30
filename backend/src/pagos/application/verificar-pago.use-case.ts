import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  PagosRepositorio,
  puedeOperarServicio,
  type EstadoPago,
  type MetodoPagoPasarela,
} from '../domain/pago.js';
import { SincronizarPagoService } from './sincronizar-pago.service.js';

export interface ResultadoVerificacionPago {
  servicioId: string;
  estadoPago: EstadoPago;
  metodoPago: MetodoPagoPasarela | null;
  monto: number;
  transaccionId?: string;
}

// GET /pagos/servicio/:id/estado: consulta Megapagos (cifrado) y deja el estado sincronizado en la base.
@Injectable()
export class VerificarPagoUseCase {
  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly sincronizarPago: SincronizarPagoService,
  ) {}

  async execute(userId: string, servicioId: string, userRole?: string): Promise<ResultadoVerificacionPago> {
    const servicio = await this.pagosRepositorio.buscarServicio(servicioId);
    if (!servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }
    if (!puedeOperarServicio(servicio, userId, userRole)) {
      throw new ForbiddenException('No tienes permiso para consultar este servicio');
    }

    const pago = await this.sincronizarPago.sincronizarServicio(servicioId);
    return {
      servicioId,
      estadoPago: pago?.estado ?? servicio.estadoPago,
      metodoPago: pago?.metodoPago ?? null,
      monto: pago?.monto ?? servicio.precio,
      ...(pago?.transaccionId ? { transaccionId: pago.transaccionId } : {}),
    };
  }
}
