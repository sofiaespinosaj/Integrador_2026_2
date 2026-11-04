import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfiguracionResumen } from '../application/puertos.js';

// HU44 · T-22b · D-13, RF-14 — Interruptor del resumen de verificación: la variable de entorno RESUMEN_REGULATORIO_ACTIVO. APAGADO por defecto:
// solo el valor EXACTO `true` lo enciende; `TRUE`, `1`, `yes`, ` true `, vacío o sin la variable lo dejan apagado. Se lee en cada consulta (el
// valor viene del entorno del contenedor: para cambiarlo hay que recrearlo, no basta reiniciarlo).
@Injectable()
export class ConfiguracionResumenEntorno extends ConfiguracionResumen {
  constructor(private readonly config: ConfigService) {
    super();
  }

  activo(): boolean {
    return this.config.get<unknown>('RESUMEN_REGULATORIO_ACTIVO') === 'true';
  }
}
