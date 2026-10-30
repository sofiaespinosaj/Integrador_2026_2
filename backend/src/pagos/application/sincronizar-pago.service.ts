import { Injectable, Logger } from '@nestjs/common';
import { PagosRepositorio, type IntentoPago, type Pago } from '../domain/pago.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';

// Un intento que sigue pendiente después de esto se da por vencido (PSE y Bre-B expiran mucho antes).
export const VIGENCIA_MAXIMA_INTENTO_MS = 24 * 60 * 60 * 1000;

// Lleva a la base lo que responde Megapagos (/transaction/get-info cifrado). Lo usan la consulta del cliente,
// el retorno de la pasarela y el cron de conciliación, así que el estado se sincroniza aunque el cliente no vuelva a la app.
@Injectable()
export class SincronizarPagoService {
  private readonly logger = new Logger(SincronizarPagoService.name);

  constructor(
    private readonly pagosRepositorio: PagosRepositorio,
    private readonly megapagosClient: MegapagosClient,
  ) {}

  // Un intento que falla al consultarse no detiene a los demás: se reintenta en la próxima pasada.
  async sincronizarIntentos(intentos: IntentoPago[], ahora: number = Date.now()): Promise<void> {
    const pagosAprobados = new Set<string>();

    for (const intento of intentos) {
      try {
        const consulta = await this.megapagosClient.consultarEstadoTransaccion(intento.transaccionId);
        const verificacion = {
          codigo: consulta.codigoMegapagos ?? null,
          mensaje: consulta.mensaje ?? null,
          verificadoEn: new Date(ahora).toISOString(),
        };
        if (consulta.estado !== 'pendiente') {
          const estadoPago = await this.pagosRepositorio.sincronizarIntento(intento.id, consulta.estado, verificacion);
          if (consulta.estado === 'pagado') {
            if (pagosAprobados.has(intento.pagoId)) {
              this.logger.error(
                `[ALERTA DOBLE COBRO] Intento ${intento.id} (tx: ${intento.transaccionId}) confirmado como PAGADO ` +
                  `pero el pago ${intento.pagoId} ya tenía una transacción pagada en esta pasada. ` +
                  `Posible transacción duplicada pagada por el cliente. Requiere reembolso.`,
              );
            }
            pagosAprobados.add(intento.pagoId);
          }
          this.logger.log(`Intento ${intento.id} → ${consulta.estado}; pago del servicio ${intento.servicioId}: ${estadoPago}`);
        } else if (ahora - Date.parse(intento.creadoAt) > VIGENCIA_MAXIMA_INTENTO_MS) {
          await this.pagosRepositorio.sincronizarIntento(intento.id, 'fallido', { ...verificacion, motivo: 'vencido' });
          this.logger.log(`Intento ${intento.id} vencido sin confirmación`);
        }
      } catch (error) {
        this.logger.warn(`No se pudo sincronizar el intento ${intento.id}: ${(error as Error).message}`);
      }
    }
  }

  // Devuelve el pago del servicio ya sincronizado (o null si el servicio nunca inició un pago).
  async sincronizarServicio(servicioId: string): Promise<Pago | null> {
    const pago = await this.pagosRepositorio.buscarPagoDeServicio(servicioId);
    if (!pago || pago.estado !== 'pendiente') return pago;

    const intentos = await this.pagosRepositorio.listarIntentosPendientes(pago.id);
    if (intentos.length === 0) return pago;

    await this.sincronizarIntentos(intentos);
    return this.pagosRepositorio.buscarPagoDeServicio(servicioId);
  }
}
