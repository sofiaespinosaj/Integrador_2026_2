// HU08 – Gestión efímera de la carrera de asignación de conductores con Redis.
// Coordina las ofertas con TTL de 120s, exclusión de conductores ya notificados
// y el lock optimista First-Come, First-Served mediante script atómico Lua.

import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.service.js';

@Injectable()
export class AsignacionService {
  private readonly logger = new Logger(AsignacionService.name);

  constructor(private readonly redis: RedisService) {}

  /**
   * Registra una nueva oferta para el servicio en Redis con TTL de 120s.
   * Devuelve true si pudo crearse (sin oferta activa vigente).
   */
  async iniciarOferta(servicioId: string, candidatos: string[]): Promise<boolean> {
    const tieneOfertaActiva = await this.redis.hasActiveOffer(servicioId);
    if (tieneOfertaActiva) {
      this.logger.debug(`Servicio ${servicioId} ya tiene una oferta activa en Redis`);
      return false;
    }

    await this.redis.saveOffers(servicioId, candidatos, 120);
    await this.redis.addAlreadyNotified(servicioId, candidatos);
    this.logger.log(
      `Oferta guardada en Redis para servicio [${servicioId}] con ${candidatos.length} candidatos: [${candidatos.join(', ')}]`,
    );
    return true;
  }

  /**
   * Reinicia el conjunto `already_notified` en Redis para el servicio dado.
   * Se usa cuando la búsqueda no encontró candidatos tras excluir los ya notificados.
   */
  async resetAlreadyNotified(servicioId: string): Promise<void> {
    this.logger.log(`Reseteando Redis already_notified para servicio [${servicioId}]`);
    await this.redis.clearServicio(servicioId);
    // Note: clearServicio also removes offers and winner; safe because no active offer exists here.
  }
   
  async yaNotificados(servicioId: string): Promise<Set<string>> {
    const lista = await this.redis.getAlreadyNotified(servicioId);
    this.logger.debug(
      `Redis getAlreadyNotified para servicio [${servicioId}]: [${lista.join(', ')}]`,
    );
    return new Set(lista);
  }

  /**
   * Verifica si la oferta expiró en Redis (TTL 2 min).
   */
  async ofertaExpirada(servicioId: string): Promise<boolean> {
    const activa = await this.redis.hasActiveOffer(servicioId);
    this.logger.debug(
      `Verificando ofertaExpirada en Redis para servicio [${servicioId}]: ofertaActiva=${activa}`,
    );
    return !activa;
  }

  /**
   * Intenta adjudicar el servicio al conductor mediante el script Lua atómico SETNX.
   * Devuelve true solo si fue el primero en llegar (lock optimista).
   */
  async tryAcquireWinner(servicioId: string, conductorId: string): Promise<boolean> {
    const gano = await this.redis.acquireWinnerLock(servicioId, conductorId, 120);
    if (gano) {
      this.logger.log(`Servicio ${servicioId}: lock de ganador adquirido por conductor ${conductorId}`);
    } else {
      this.logger.warn(`Servicio ${servicioId}: conductor ${conductorId} perdió la carrera (lock no concedido)`);
    }
    return gano;
  }

  /**
   * Revierte la adjudicación en Redis si la transacción en la BD falló (ej. rowCount = 0).
   */
  async revertirWinner(servicioId: string): Promise<void> {
    await this.redis.releaseWinnerLock(servicioId);
    this.logger.warn(`Servicio ${servicioId}: lock de ganador revertido tras fallo en base de datos`);
  }

  /**
   * Registra el rechazo de la oferta por parte de un conductor.
   * Lo elimina de la lista efímera de ofertas en Redis y lo añade a already_notified.
   */
  async rechazarOferta(servicioId: string, conductorId: string): Promise<void> {
    await this.redis.removeConductorFromOffer(servicioId, conductorId);
    await this.redis.addAlreadyNotified(servicioId, [conductorId]);
    this.logger.log(`Servicio ${servicioId}: conductor ${conductorId} rechazó la oferta`);
  }

  /**
   * Limpia el estado del servicio en Redis (al finalizar el flujo con éxito).
   */
  async limpiar(servicioId: string): Promise<void> {
    await this.redis.clearServicio(servicioId);
  }
}
