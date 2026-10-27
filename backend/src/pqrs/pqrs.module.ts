import { Module } from '@nestjs/common';
import { PqrsController } from './presentation/pqrs.controller.js';
import { AdminPqrsController } from './presentation/admin-pqrs.controller.js';
import { PqrsService } from './application/pqrs.service.js';
import { SupabasePqrsRepositorio } from './infrastructure/supabase-pqrs.repositorio.js';
import { AdminDashboardModule } from '../admin-dashboard/admin-dashboard.module.js';
import { VerificacionesModule } from '../verificaciones/verificaciones.module.js';

@Module({
  imports: [AdminDashboardModule, VerificacionesModule],
  controllers: [PqrsController, AdminPqrsController],
  providers: [
    PqrsService,
    SupabasePqrsRepositorio,
  ],
  exports: [PqrsService],
})
export class PqrsModule {}
