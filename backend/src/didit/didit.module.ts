import { Module } from '@nestjs/common';
import { DiditService } from './application/didit.service.js';
import { DiditApiClient } from './infrastructure/didit-api.client.js';
import { DiditController } from './presentation/didit.controller.js';

@Module({
  controllers: [DiditController],
  providers: [DiditService, DiditApiClient],
  exports: [DiditService, DiditApiClient],
})
export class DiditModule {}
