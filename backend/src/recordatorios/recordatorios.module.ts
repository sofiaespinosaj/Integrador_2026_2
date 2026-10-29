import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { VerificacionesModule } from '../verificaciones/verificaciones.module.js';
import { OpenWeatherService } from './infrastructure/open-weather.service.js';
import { SupabaseRecordatoriosRepository } from './infrastructure/supabase-recordatorios.repository.js';
import { EvaluarRecordatoriosUseCase } from './application/evaluar-recordatorios.use-case.js';
import { RecordatoriosScheduler } from './infrastructure/recordatorios.scheduler.js';
import { RecordatoriosController } from './presentation/recordatorios.controller.js';

@Module({
  imports: [ConfigModule, VerificacionesModule],
  controllers: [RecordatoriosController],
  providers: [
    OpenWeatherService,
    SupabaseRecordatoriosRepository,
    EvaluarRecordatoriosUseCase,
    RecordatoriosScheduler,
  ],
  exports: [
    EvaluarRecordatoriosUseCase,
    SupabaseRecordatoriosRepository,
  ],
})
export class RecordatoriosModule {}

