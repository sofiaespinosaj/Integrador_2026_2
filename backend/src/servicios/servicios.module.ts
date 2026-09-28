import { Module } from '@nestjs/common';
import { ServiciosGateway } from './application/servicios.gateway.js';
import { SupabaseServiciosGateway } from './infrastructure/supabase-servicios.gateway.js';
import { GetCatalogoUseCase } from './application/get-catalogo.use-case.js';
import { GetVehiculosUseCase } from './application/get-vehiculos.use-case.js';
import { ServiciosController } from './presentation/servicios.controller.js';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [ConfigModule],
  controllers: [ServiciosController],
  providers: [
    {
      provide: ServiciosGateway,
      useClass: SupabaseServiciosGateway,
    },
    GetCatalogoUseCase,
    GetVehiculosUseCase,
  ],
})
export class ServiciosModule {}
