import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfiguracionFotoConductor } from '../application/puertos.js';

// HU44 · RF-15 — Interruptor «foto obligatoria del conductor»: variable FOTO_CONDUCTOR_OBLIGATORIA. APAGADO por defecto: solo el valor EXACTO
// `true` lo enciende. Se lee en cada consulta; cambiarlo exige recrear el contenedor (docker compose up -d --force-recreate backend).
@Injectable()
export class ConfiguracionFotoConductorEntorno extends ConfiguracionFotoConductor {
  constructor(private readonly config: ConfigService) {
    super();
  }

  obligatoria(): boolean {
    return this.config.get<unknown>('FOTO_CONDUCTOR_OBLIGATORIA') === 'true';
  }
}
