import { Module } from '@nestjs/common';
import { ProcesarTarjetaOCRUseCase } from './application/procesar-tarjeta-ocr.use-case.js';
import { ConfirmarVehiculoUseCase } from './application/confirmar-vehiculo.use-case.js';
import { ListarVehiculosUseCase } from './application/listar-vehiculos.use-case.js';
import { ActualizarVehiculoUseCase } from './application/actualizar-vehiculo.use-case.js';
import { TarjetaOCRGateway, VehiculosRepositorio } from './domain/vehiculos.gateway.js';
import { HttpTarjetaOCRGateway } from './infrastructure/http-tarjeta-ocr.gateway.js';
import { SupabaseVehiculosRepositorio } from './infrastructure/supabase-vehiculos.repositorio.js';
import { VehiculosController } from './presentation/vehiculos.controller.js';

@Module({
  controllers: [VehiculosController],
  providers: [
    ProcesarTarjetaOCRUseCase,
    ConfirmarVehiculoUseCase,
    ListarVehiculosUseCase,
    ActualizarVehiculoUseCase,
    {
      provide: TarjetaOCRGateway,
      useClass: HttpTarjetaOCRGateway,
    },
    {
      provide: VehiculosRepositorio,
      useClass: SupabaseVehiculosRepositorio,
    },
  ],
})
export class VehiculosModule {}
