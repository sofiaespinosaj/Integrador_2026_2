import { Injectable } from '@nestjs/common';
import { PagosRepositorio, type EstadoPago } from '../domain/pago.js';
import { SincronizarPagoService } from './sincronizar-pago.service.js';

export type EstadoRetorno = EstadoPago | 'desconocido';

export interface ResultadoRetorno {
  servicioId: string | null;
  estado: EstadoRetorno;
}

// El idRequest lo genera el backend: 18 caracteres hexadecimales en mayúscula. Cualquier otra cosa ni se consulta.
const FORMATO_ID_REQUEST = /^[A-F0-9]{18}$/;

// GET /pagos/megapagos/retorno/:idRequest — Megapagos redirige aquí al terminar en PSE. Es público (el navegador del
// pagador no lleva token): solo sincroniza el intento que corresponde a ese idRequest y responde el estado resultante.
@Injectable()
export class ProcesarRetornoUseCase {
  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly sincronizarPago: SincronizarPagoService,
  ) {}

  async execute(idRequest?: string): Promise<ResultadoRetorno> {
    if (!idRequest || !FORMATO_ID_REQUEST.test(idRequest)) {
      return { servicioId: null, estado: 'desconocido' };
    }

    const intento = await this.pagosRepositorio.buscarIntentoPorIdRequest(idRequest);
    if (!intento) {
      return { servicioId: null, estado: 'desconocido' };
    }

    if (intento.estado === 'pendiente') {
      await this.sincronizarPago.sincronizarIntentos([intento]);
    }
    const pago = await this.pagosRepositorio.buscarPagoDeServicio(intento.servicioId);
    return { servicioId: intento.servicioId, estado: pago?.estado ?? 'pendiente' };
  }
}
