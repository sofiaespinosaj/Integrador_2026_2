import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { DiditModule } from '../didit/didit.module.js';
import { LegalModule } from '../legal/legal.module.js';
import { PerfilFotoModule } from '../perfil-foto/perfil-foto.module.js';
import { CuentaRepository } from './application/cuenta.repository.js';
import { DiditBorradoGateway } from './application/didit-borrado.gateway.js';
import { EliminarCuentaUseCase } from './application/eliminar-cuenta.use-case.js';
import { PurgarEliminadasService } from './application/purgar-eliminadas.service.js';
import { ReaceptarBiometriaUseCase } from './application/reaceptar-biometria.use-case.js';
import { ReactivarCuentaUseCase } from './application/reactivar-cuenta.use-case.js';
import { RevocarBiometriaUseCase } from './application/revocar-biometria.use-case.js';
import { ReintentarDiditService } from './application/reintentar-didit.service.js';
import { CuentaScheduler } from './cuenta.scheduler.js';
import { DiditBorradoAdapter } from './infrastructure/didit-borrado.adapter.js';
import { SupabaseCuentaRepository } from './infrastructure/supabase-cuenta.repository.js';
import { AdminSolicitudesController } from './presentation/admin-solicitudes.controller.js';
import { CuentaController } from './presentation/cuenta.controller.js';

// HU33: eliminación de cuenta, solicitudes y reintento del borrado en Didit (design.md §4).
@Module({
  // HU44: PerfilFotoModule exporta BorrarFotoPerfil (paso «foto_perfil» de la eliminación).
  imports: [ConfigModule, AuthModule, DiditModule, LegalModule, PerfilFotoModule],
  controllers: [CuentaController, AdminSolicitudesController],
  providers: [
    EliminarCuentaUseCase,
    RevocarBiometriaUseCase,
    ReaceptarBiometriaUseCase,
    ReactivarCuentaUseCase,
    ReintentarDiditService,
    PurgarEliminadasService,
    CuentaScheduler,
    { provide: CuentaRepository, useClass: SupabaseCuentaRepository },
    { provide: DiditBorradoGateway, useClass: DiditBorradoAdapter },
  ],
})
export class CuentaModule {}
