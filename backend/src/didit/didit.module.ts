import { Module } from '@nestjs/common';
import { DiditLicenciaService } from './application/didit-licencia.service.js';
import { DiditService } from './application/didit.service.js';
import { DiditApiClient } from './infrastructure/didit-api.client.js';
import { DiditLicenciaController } from './presentation/didit-licencia.controller.js';
import { DiditController } from './presentation/didit.controller.js';
import { VerificacionesModule } from '../verificaciones/verificaciones.module.js';
import { PerfilFotoModule } from '../perfil-foto/perfil-foto.module.js';

@Module({
  imports: [VerificacionesModule, PerfilFotoModule],
  controllers: [DiditController, DiditLicenciaController],
  providers: [DiditService, DiditLicenciaService, DiditApiClient],
  exports: [DiditService, DiditLicenciaService, DiditApiClient],
})
export class DiditModule {}
