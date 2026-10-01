import { Module } from '@nestjs/common';
import { DiditModule } from '../didit/didit.module.js';
import { RetencionBiometricosService } from './application/retencion-biometricos.service.js';
import { RetencionRepository } from './application/retencion.repository.js';
import { SupabaseRetencionRepository } from './infrastructure/supabase-retencion.repository.js';

// HU32: borrado de fotos de cédula y rostro a los 30 días (RF-20 a RF-22).
@Module({
  imports: [DiditModule],
  providers: [
    RetencionBiometricosService,
    { provide: RetencionRepository, useClass: SupabaseRetencionRepository },
  ],
  exports: [RetencionBiometricosService],
})
export class RetencionModule {}
