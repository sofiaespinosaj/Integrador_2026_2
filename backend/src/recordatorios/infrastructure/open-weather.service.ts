import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PronosticoClimaItem } from '../domain/recordatorio.js';

@Injectable()
export class OpenWeatherService {
  private readonly logger = new Logger(OpenWeatherService.name);
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('OPENWEATHER_API_KEY') || '';
    if (!this.apiKey) {
      this.logger.warn(
        'OPENWEATHER_API_KEY no está definida en las variables de entorno (.env).',
      );
    }
  }

  /**
   * Consulta el pronóstico de 5 días / intervalos de 3 horas de OpenWeatherMap
   * para las coordenadas geográficas dadas utilizando estrictamente la API Key del .env.
   * Retorna null cuando no hay API key configurada, ante falla HTTP o error de conexión.
   */
  async obtenerPronostico(lat: number, lon: number): Promise<PronosticoClimaItem[] | null> {
    if (!this.apiKey) {
      this.logger.warn(
        'Omitiendo consulta meteorológica: falta configurar OPENWEATHER_API_KEY en .env',
      );
      return null;
    }

    const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${this.apiKey}&units=metric&lang=es`;

    try {
      const respuesta = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });

      if (!respuesta.ok) {
        const errorText = await respuesta.text().catch(() => '');
        this.logger.warn(
          `OpenWeatherMap devolvió status ${respuesta.status} para lat=${lat}, lon=${lon}: ${errorText}`,
        );
        return null;
      }

      const datos = (await respuesta.json()) as { list?: PronosticoClimaItem[] };
      return datos.list ?? null;
    } catch (error) {
      this.logger.warn(
        `Error al consultar OpenWeatherMap para lat=${lat}, lon=${lon}: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
