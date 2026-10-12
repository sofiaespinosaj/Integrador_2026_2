import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TwilioNotificationService } from './twilio-notification.service.js';
import { VerificacionesOrchestratorService } from './verificaciones-orchestrator.service.js';

@Module({
  imports: [ConfigModule],
  providers: [
    TwilioNotificationService,
    VerificacionesOrchestratorService,
  ],
  exports: [
    TwilioNotificationService,
    VerificacionesOrchestratorService,
  ],
})
export class VerificacionesModule {}

