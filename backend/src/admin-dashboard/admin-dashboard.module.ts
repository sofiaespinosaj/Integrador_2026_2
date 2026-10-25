import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminDashboardRepositorio } from './application/admin-dashboard.repositorio.js';
import { AdminDashboardService } from './application/admin-dashboard.service.js';
import { SupabaseAdminDashboardRepositorio } from './infrastructure/supabase-admin-dashboard.repositorio.js';
import { AdminDashboardController } from './presentation/admin-dashboard.controller.js';
import { AdminLavaderosController } from './presentation/admin-lavaderos.controller.js';
import { AdministradorGuard } from './presentation/administrador.guard.js';

import { CryptoBancarioService } from '../datos-bancarios/application/crypto-bancario.service.js';

// HU26 & HU24: panel web de administración. Supervisión integral, verificación manual y gestión de lavaderos.
@Module({
  imports: [ConfigModule],
  controllers: [AdminDashboardController, AdminLavaderosController],
  providers: [
    AdminDashboardService,
    AdministradorGuard,
    CryptoBancarioService,
    { provide: AdminDashboardRepositorio, useClass: SupabaseAdminDashboardRepositorio },
  ],
  exports: [AdminDashboardService, AdministradorGuard],
})
export class AdminDashboardModule {}
