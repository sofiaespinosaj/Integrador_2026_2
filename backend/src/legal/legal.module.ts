import { Module } from '@nestjs/common';
import { AceptacionesRepository } from './application/aceptaciones.repository.js';
import { AceptacionesService } from './application/aceptaciones.service.js';
import { AceptacionesController } from './presentation/aceptaciones.controller.js';
import { LegalController } from './presentation/legal.controller.js';
import { DocumentosRepository } from './application/documentos.repository.js';
import { SupabaseAceptacionesRepository } from './infrastructure/supabase-aceptaciones.repository.js';
import { SupabaseDocumentosRepository } from './infrastructure/supabase-documentos.repository.js';

import { ConfigModule } from '@nestjs/config';

// HU32: documentos legales, aceptaciones y re-aceptación (design.md §5.1).
@Module({
  imports: [ConfigModule],
  controllers: [LegalController, AceptacionesController],
  providers: [
    AceptacionesService,
    { provide: DocumentosRepository, useClass: SupabaseDocumentosRepository },
    { provide: AceptacionesRepository, useClass: SupabaseAceptacionesRepository },
  ],
  exports: [DocumentosRepository, AceptacionesRepository, AceptacionesService],
})
export class LegalModule {}
