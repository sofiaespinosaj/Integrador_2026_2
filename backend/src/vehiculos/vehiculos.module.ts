import { Module } from '@nestjs/common';
import { ProcesarTarjetaOCRUseCase } from './application/procesar-tarjeta-ocr.use-case.js';
import { ConfirmarVehiculoUseCase } from './application/confirmar-vehiculo.use-case.js';
import { ListarVehiculosUseCase } from './application/listar-vehiculos.use-case.js';
import { ActualizarVehiculoUseCase } from './application/actualizar-vehiculo.use-case.js';
import { EliminarVehiculoUseCase } from './application/eliminar-vehiculo.use-case.js';
import { RuntGateway, TarjetaOCRGateway, VehiculosRepositorio } from './domain/vehiculos.gateway.js';
import { HttpTarjetaOCRGateway } from './infrastructure/http-tarjeta-ocr.gateway.js';
import { HttpRuntGateway } from './infrastructure/http-runt.gateway.js';
import { SupabaseVehiculosRepositorio } from './infrastructure/supabase-vehiculos.repositorio.js';
import { VehiculosController } from './presentation/vehiculos.controller.js';

@Module({
  controllers: [VehiculosController],
  providers: [
    ProcesarTarjetaOCRUseCase,
    ConfirmarVehiculoUseCase,
    ListarVehiculosUseCase,
    ActualizarVehiculoUseCase,
    EliminarVehiculoUseCase,
    {
      provide: TarjetaOCRGateway,
      useClass: HttpTarjetaOCRGateway,
    },
    {
      provide: VehiculosRepositorio,
      useClass: SupabaseVehiculosRepositorio,
    },
    {
      provide: RuntGateway,
      useClass: HttpRuntGateway,
    },
  ],
})
export class VehiculosModule {}
