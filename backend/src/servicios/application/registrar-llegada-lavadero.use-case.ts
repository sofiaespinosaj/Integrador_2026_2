import { Injectable, Logger } from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { ResultadoCambioDeEstado } from './motor-estados.gateway.js';

export interface SolicitudLlegadaLavadero {
  servicioId: string;
  conductorUserId: string;
}

export interface ResultadoLlegadaLavadero extends ResultadoCambioDeEstado {
  timestamp: string;
  fechaHoraIngreso: string;
}

@Injectable()
export class RegistrarLlegadaLavaderoUseCase {
  private readonly logger = new Logger(RegistrarLlegadaLavaderoUseCase.name);

  constructor(private readonly cambiarEstado: CambiarEstadoServicioUseCase) {}

  async execute(solicitud: SolicitudLlegadaLavadero): Promise<ResultadoLlegadaLavadero> {
    const res = await this.cambiarEstado.execute({
      servicioId: solicitud.servicioId,
      estadoEsperado: 'en_camino_lavadero',
      estadoDestino: 'en_lavadero',
      rol: 'conductor',
      actorId: solicitud.conductorUserId,
    });

    const timestamp = new Date().toISOString();

    this.logger.log(
      `Conductor ${solicitud.conductorUserId} registró llegada al lavadero para el servicio ${solicitud.servicioId} (resultado: ${res.resultado}, timestamp: ${timestamp})`,
    );

    return {
      ...res,
      timestamp,
      fechaHoraIngreso: timestamp,
    };
  }
}
