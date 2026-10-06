import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PurgarEliminadasService } from './application/purgar-eliminadas.service.js';
import { ReintentarDiditService } from './application/reintentar-didit.service.js';

// Corre al arrancar (el backend todavía corre en un computador que no siempre está encendido, DD-6) y todos los días
// a las 3:30 a. m. de Colombia, después de la retención de biométricos. Un fallo no tumba el arranque: se repite en la
// siguiente ejecución. Solo conteos en el registro.
@Injectable()
export class CuentaScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(CuentaScheduler.name);

  constructor(
    private readonly didit: ReintentarDiditService,
    private readonly purga: PurgarEliminadasService,
  ) {}

  // Sin await: el arranque de la API no espera.
  onApplicationBootstrap(): void {
    void this.correr();
  }

  @Cron('30 3 * * *', { name: 'cuenta-mantenimiento', timeZone: 'America/Bogota' })
  async correr(): Promise<void> {
    await this.paso('reintento de borrados en Didit', () => this.didit.ejecutar());
    await this.paso('purga de marcas de cuentas eliminadas', () => this.purga.ejecutar());
  }

  private async paso(nombre: string, accion: () => Promise<unknown>): Promise<void> {
    try {
      await accion();
    } catch (error) {
      this.logger.error(`Cuenta: no se pudo ejecutar el ${nombre} (${error instanceof Error ? error.message.slice(0, 120) : 'error'})`);
    }
  }
}
