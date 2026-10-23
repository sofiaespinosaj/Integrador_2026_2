import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminDashboardRepositorio } from './application/admin-dashboard.repositorio.js';
import { AdminDashboardService } from './application/admin-dashboard.service.js';
import { SupabaseAdminDashboardRepositorio } from './infrastructure/supabase-admin-dashboard.repositorio.js';
import { AdminDashboardController } from './presentation/admin-dashboard.controller.js';
import { AdministradorGuard } from './presentation/administrador.guard.js';

// HU26: panel web de administración (solo lectura).
@Module({
  imports: [ConfigModule],
  controllers: [AdminDashboardController],
  providers: [
    AdminDashboardService,
    AdministradorGuard,
    { provide: AdminDashboardRepositorio, useClass: SupabaseAdminDashboardRepositorio },
  ],
})
export class AdminDashboardModule {}
