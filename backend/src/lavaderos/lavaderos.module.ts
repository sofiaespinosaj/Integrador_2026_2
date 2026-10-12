import { Module } from '@nestjs/common';
import { LavaderosRepositorio } from './domain/lavaderos.gateway.js';
import { SupabaseLavaderosRepositorio } from './infrastructure/supabase-lavaderos.repositorio.js';
import { ListarLavaderosUseCase } from './application/listar-lavaderos.use-case.js';
import { AsignarLavaderoUseCase } from './application/asignar-lavadero.use-case.js';
import { LavaderosController } from './presentation/lavaderos.controller.js';

@Module({
  controllers: [LavaderosController],
  providers: [
    ListarLavaderosUseCase,
    AsignarLavaderoUseCase,
    {
      provide: LavaderosRepositorio,
      useClass: SupabaseLavaderosRepositorio,
    },
  ],
})
export class LavaderosModule {}
