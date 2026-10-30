import { ConflictException, Injectable } from '@nestjs/common';
import { CrearServicioUseCase } from './crear-servicio.use-case.js';
import type { ServicioCreado, SolicitudNuevoServicio } from '../domain/servicio.js';
import {
  IniciarPagoService,
  type DatosPago,
  type DetallePagoIniciado,
} from '../../pagos/application/iniciar-pago.service.js';

export interface SolicitudNuevoServicioConPago extends SolicitudNuevoServicio {
  pago: DatosPago;
}

export interface ResultadoCrearServicioConPago {
  servicio: ServicioCreado;
  creado: boolean;
  pago: DetallePagoIniciado;
}

// HU21 «Pagar y Agendar»: crea (o recupera, mismo id) el servicio de HU06 en «Pendiente de pago» e inicia la
// transacción en Megapagos. El conductor solo se busca cuando el pago queda aprobado (cron de asignación).
@Injectable()
export class CrearServicioConPagoUseCase {
  constructor(
    private readonly crearServicioUseCase: CrearServicioUseCase,
    private readonly iniciarPago: IniciarPagoService,
  ) {}

  async execute(userId: string, solicitud: SolicitudNuevoServicioConPago): Promise<ResultadoCrearServicioConPago> {
    const { pago: datosPago, ...datosServicio } = solicitud;

    // Primero los datos del pagador: si faltan, se responde 400 sin crear un servicio que nadie va a pagar.
    const pagador = await this.iniciarPago.prepararPagador(userId, datosPago, datosServicio.direccion);

    const { servicio, creado } = await this.crearServicioUseCase.execute(userId, datosServicio);
    // Reintento con el mismo id de un servicio que ya avanzó o se canceló: no se cobra.
    if (servicio.estado !== 'solicitado') {
      throw new ConflictException('Este servicio ya no admite pagos');
    }

    const pago = await this.iniciarPago.iniciar(
      { id: servicio.id, precio: servicio.precio, tipoLavadoNombre: servicio.tipoLavado.nombre },
      pagador,
    );
    return { servicio, creado, pago };
  }
}
