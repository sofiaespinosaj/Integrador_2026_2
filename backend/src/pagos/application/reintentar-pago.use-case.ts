import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PagosRepositorio, puedeOperarServicio, type MetodoPagoPasarela } from '../domain/pago.js';
import { IniciarPagoService, MSG_YA_PAGADO, type DatosPago } from './iniciar-pago.service.js';

export interface ResultadoReintentoPago {
  servicioId: string;
  estadoPago: 'pendiente' | 'pagado';
  metodoPago: MetodoPagoPasarela;
  monto: number;
  pseURL?: string;
  transactionId?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
}

// POST /pagos/servicio/:id/reintentar: un intento nuevo sobre el mismo servicio (no se duplica la solicitud).
@Injectable()
export class ReintentarPagoUseCase {
  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly iniciarPago: IniciarPagoService,
  ) {}

  async execute(
    userId: string,
    servicioId: string,
    datos: DatosPago,
    userRole?: string,
  ): Promise<ResultadoReintentoPago> {
    const servicio = await this.pagosRepositorio.buscarServicio(servicioId);
    if (!servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }
    if (!puedeOperarServicio(servicio, userId, userRole)) {
      throw new ForbiddenException('No tienes permiso para pagar este servicio');
    }
    if (servicio.estadoPago === 'pagado') {
      throw new ConflictException(MSG_YA_PAGADO);
    }
    if (servicio.estado !== 'solicitado') {
      throw new ConflictException('Este servicio ya no admite pagos');
    }

    // Los datos que falten se toman del perfil del dueño del servicio (también cuando reintenta un admin).
    const pagador = await this.iniciarPago.prepararPagador(servicio.clienteUserId ?? userId, datos, servicio.direccion);
    const detalle = await this.iniciarPago.iniciar(servicio, pagador);

    return {
      servicioId,
      estadoPago: detalle.estado,
      metodoPago: detalle.metodo,
      monto: servicio.precio,
      transactionId: detalle.transactionId,
      ...(detalle.pseURL ? { pseURL: detalle.pseURL } : {}),
      ...(detalle.key !== undefined ? { key: detalle.key } : {}),
      ...(detalle.base64Qr !== undefined ? { base64Qr: detalle.base64Qr } : {}),
      ...(detalle.expirationDate ? { expirationDate: detalle.expirationDate } : {}),
    };
  }
}
