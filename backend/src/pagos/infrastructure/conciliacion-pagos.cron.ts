import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PagosRepositorio } from '../domain/pago.js';
import { SincronizarPagoService } from '../application/sincronizar-pago.service.js';

// Intentos revisados por pasada: los más antiguos primero, así los vencidos salen de la cola.
export const LOTE_CONCILIACION = 50;

// HU21: confirma (o vence) los pagos pendientes aunque el cliente no vuelva a la app ni pase por el retorno.
@Injectable()
export class ConciliacionPagosCron {
  private readonly logger = new Logger(ConciliacionPagosCron.name);
  private enCurso = false;

  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly sincronizarPago: SincronizarPagoService,
  ) {}

  @Cron('*/5 * * * *', { name: 'hu21-conciliacion-pagos' })
  async conciliar(): Promise<void> {
    // Una pasada lenta no se solapa con la siguiente.
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      const intentos = await this.pagosRepositorio.listarIntentosPendientesGlobal(LOTE_CONCILIACION);
      if (intentos.length > 0) {
        await this.sincronizarPago.sincronizarIntentos(intentos);
      }
    } catch (error) {
      this.logger.error(`Conciliación de pagos falló: ${(error as Error).message}`);
    } finally {
      this.enCurso = false;
    }
  }
}
