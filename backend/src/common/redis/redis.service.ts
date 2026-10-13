// HU08 – Servicio de Redis para la gestión efímera de ofertas de asignación y lock optimista.
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

// Script atómico Lua aprobado en la arquitectura
const LUA_LOCK_SCRIPT = `
if redis.call('SETNX', KEYS[1], ARGV[1]) == 1 then
  redis.call('EXPIRE', KEYS[1], 120)
  return 1
else
  return 0
end
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private isConnected = false;

  // Fallback en memoria en caso de contingencia si Redis no estuviese disponible
  private readonly fallbackMemory = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly fallbackSets = new Map<string, Set<string>>();

  constructor(config: ConfigService) {
    const redisUrl =
      config.get<string>('REDIS_URL') ||
      process.env.REDIS_URL ||
      'redis://127.0.0.1:6379';

    try {
      this.client = new Redis(redisUrl, {
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
          if (times > 5) return null; // No reintentar indefinidamente
          return Math.min(times * 100, 2000);
        },
        lazyConnect: true,
      });

      this.client.on('connect', () => {
        this.isConnected = true;
        this.logger.log(`Conectado exitosamente a Redis en ${redisUrl}`);
      });

      this.client.on('error', (err) => {
        this.isConnected = false;
        this.logger.warn(`Aviso de conexión a Redis: ${err.message}`);
      });

      // Conexión no bloqueante
      void this.client.connect().catch((err) => {
        this.logger.warn(`No se pudo conectar a Redis (${err.message}). Operando con fallback en memoria.`);
      });
    } catch (e) {
      this.logger.warn(`Error inicializando cliente Redis: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        // Silencioso al apagar
      }
    }
  }

  /**
   * Intenta adjudicar el servicio al conductor mediante el script Lua atómico SETNX + EXPIRE 120.
   * Retorna true si ganó (1), false si otro conductor ya ganó (0).
   */
  async acquireWinnerLock(servicioId: string, conductorId: string, ttlSeconds = 120): Promise<boolean> {
    const key = `service:${servicioId}:winner`;

    if (this.client && this.isConnected) {
      try {
        const res = await this.client.eval(LUA_LOCK_SCRIPT, 1, key, conductorId);
        return Number(res) === 1;
      } catch (err) {
        this.logger.error(`Error ejecutando Lua lock script en Redis: ${String(err)}`);
      }
    }

    // Fallback en memoria si Redis estuviese caído
    const now = Date.now();
    const existing = this.fallbackMemory.get(key);
    if (existing && existing.expiresAt > now) {
      return false; // Ya tiene ganador
    }
    this.fallbackMemory.set(key, { value: conductorId, expiresAt: now + ttlSeconds * 1000 });
    return true;
  }

  /**
   * Libera el lock en caso de que la transacción de base de datos falle.
   */
  async releaseWinnerLock(servicioId: string): Promise<void> {
    const key = `service:${servicioId}:winner`;
    if (this.client && this.isConnected) {
      try {
        await this.client.del(key);
        return;
      } catch (err) {
        this.logger.error(`Error liberando lock de ganador en Redis: ${String(err)}`);
      }
    }
    this.fallbackMemory.delete(key);
  }

  /**
   * Guarda las ofertas enviadas para un servicio con TTL de 120 segundos.
   */
  async saveOffers(servicioId: string, conductorIds: string[], ttlSeconds = 120): Promise<void> {
    const key = `service:${servicioId}:offers`;
    const payload = JSON.stringify(conductorIds);

    if (this.client && this.isConnected) {
      try {
        await this.client.set(key, payload, 'EX', ttlSeconds);
        return;
      } catch (err) {
        this.logger.error(`Error guardando ofertas en Redis: ${String(err)}`);
      }
    }

    this.fallbackMemory.set(key, { value: conductorIds, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  /**
   * Obtiene la lista de IDs de conductores ofertados activos.
   */
  async getOffers(servicioId: string): Promise<string[]> {
    const key = `service:${servicioId}:offers`;

    if (this.client && this.isConnected) {
      try {
        const raw = await this.client.get(key);
        if (!raw) return [];
        return JSON.parse(raw) as string[];
      } catch (err) {
        this.logger.error(`Error obteniendo ofertas desde Redis: ${String(err)}`);
      }
    }

    const item = this.fallbackMemory.get(key);
    if (!item || item.expiresAt <= Date.now()) return [];
    return (item.value as string[]) || [];
  }

  /**
   * Verifica si existe una oferta vigente no expirada para el servicio.
   */
  async hasActiveOffer(servicioId: string): Promise<boolean> {
    const key = `service:${servicioId}:offers`;
    if (this.client && this.isConnected) {
      try {
        const exists = await this.client.exists(key);
        return exists === 1;
      } catch (err) {
        this.logger.error(`Error verificando oferta activa en Redis: ${String(err)}`);
      }
    }

    const item = this.fallbackMemory.get(key);
    return Boolean(item && item.expiresAt > Date.now());
  }

  /**
   * Registra conductores en el conjunto `already_notified` (Set) para excluirlos en reintentos.
   */
  async addAlreadyNotified(servicioId: string, conductorIds: string[]): Promise<void> {
    if (conductorIds.length === 0) return;
    const key = `service:${servicioId}:already_notified`;

    if (this.client && this.isConnected) {
      try {
        await this.client.sadd(key, ...conductorIds);
        await this.client.expire(key, 3600); // 1 hora de vigencia para el ciclo de asignación
        return;
      } catch (err) {
        this.logger.error(`Error registrando already_notified en Redis: ${String(err)}`);
      }
    }

    let set = this.fallbackSets.get(key);
    if (!set) {
      set = new Set<string>();
      this.fallbackSets.set(key, set);
    }
    for (const id of conductorIds) set.add(id);
  }

  /**
   * Retorna los conductores que ya han sido notificados para el servicio.
   */
  async getAlreadyNotified(servicioId: string): Promise<string[]> {
    const key = `service:${servicioId}:already_notified`;

    if (this.client && this.isConnected) {
      try {
        return await this.client.smembers(key);
      } catch (err) {
        this.logger.error(`Error obteniendo already_notified de Redis: ${String(err)}`);
      }
    }

    const set = this.fallbackSets.get(key);
    return set ? Array.from(set) : [];
  }

  /**
   * Elimina un conductor de la lista de ofertas activas (rechazo).
   */
  async removeConductorFromOffer(servicioId: string, conductorId: string): Promise<void> {
    const key = `service:${servicioId}:offers`;

    if (this.client && this.isConnected) {
      try {
        const raw = await this.client.get(key);
        if (raw) {
          const list = JSON.parse(raw) as string[];
          const filtrada = list.filter((id) => id !== conductorId);
          const ttl = await this.client.ttl(key);
          if (ttl > 0) {
            await this.client.set(key, JSON.stringify(filtrada), 'EX', ttl);
          }
        }
        return;
      } catch (err) {
        this.logger.error(`Error removiendo conductor de oferta en Redis: ${String(err)}`);
      }
    }

    const item = this.fallbackMemory.get(key);
    if (item && item.expiresAt > Date.now()) {
      const list = (item.value as string[]) || [];
      item.value = list.filter((id) => id !== conductorId);
    }
  }

  /**
   * Limpia el estado de asignación de un servicio en Redis.
   */
  async clearServicio(servicioId: string): Promise<void> {
    const keys = [
      `service:${servicioId}:offers`,
      `service:${servicioId}:winner`,
      `service:${servicioId}:already_notified`,
    ];

    if (this.client && this.isConnected) {
      try {
        await this.client.del(...keys);
        return;
      } catch (err) {
        this.logger.error(`Error limpiando llaves en Redis: ${String(err)}`);
      }
    }

    for (const k of keys) {
      this.fallbackMemory.delete(k);
      this.fallbackSets.delete(k);
    }
  }
}
