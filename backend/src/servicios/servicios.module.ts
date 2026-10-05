import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServiciosGateway } from './application/servicios.gateway.js';
import { SupabaseServiciosGateway } from './infrastructure/supabase-servicios.gateway.js';
import { GetCatalogoUseCase } from './application/get-catalogo.use-case.js';
import { ListarVehiculosSeleccionablesUseCase } from './application/listar-vehiculos-seleccionables.use-case.js';
import { ObtenerReglasUseCase } from './application/obtener-reglas.use-case.js';
import { ActualizarServicioUseCase } from './application/actualizar-servicio.use-case.js';
import { CancelarServicioUseCase } from './application/cancelar-servicio.use-case.js';
import { CrearServicioUseCase } from './application/crear-servicio.use-case.js';
import { ListarServiciosUseCase } from './application/listar-servicios.use-case.js';
import { ObtenerServicioUseCase } from './application/obtener-servicio.use-case.js';
import { Reloj } from './domain/reloj.js';
import { ServiciosRepositorio } from './domain/servicios.repositorio.js';
import { SupabaseServiciosRepositorio } from './infrastructure/supabase-servicios.repositorio.js';
import { RelojSistema } from './infrastructure/reloj-sistema.js';
import { ServiciosController } from './presentation/servicios.controller.js';
import { ListarVehiculosUseCase } from '../vehiculos/application/listar-vehiculos.use-case.js';
import { VehiculosRepositorio } from '../vehiculos/domain/vehiculos.gateway.js';
import { SupabaseVehiculosRepositorio } from '../vehiculos/infrastructure/supabase-vehiculos.repositorio.js';

@Module({
  imports: [ConfigModule],
  controllers: [ServiciosController],
  providers: [
    {
      provide: ServiciosGateway,
      useClass: SupabaseServiciosGateway,
    },
    GetCatalogoUseCase,
    ListarVehiculosSeleccionablesUseCase,
    ObtenerReglasUseCase,
    CrearServicioUseCase,
    ListarServiciosUseCase,
    ObtenerServicioUseCase,
    ActualizarServicioUseCase,
    CancelarServicioUseCase,
    { provide: Reloj, useClass: RelojSistema },
    { provide: ServiciosRepositorio, useClass: SupabaseServiciosRepositorio },
    // Reutilizados de HU03 sin modificar su módulo (design.md DD-3).
    ListarVehiculosUseCase,
    {
      provide: VehiculosRepositorio,
      useClass: SupabaseVehiculosRepositorio,
    },
  ],
})
export class ServiciosModule {}
