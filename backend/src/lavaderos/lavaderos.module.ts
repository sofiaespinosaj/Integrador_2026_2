import { Module } from '@nestjs/common';
import { LavaderosRepositorio } from './domain/lavaderos.gateway.js';
import { SupabaseLavaderosRepositorio } from './infrastructure/supabase-lavaderos.repositorio.js';
import { ListarLavaderosUseCase } from './application/listar-lavaderos.use-case.js';
import { AsignarLavaderoUseCase } from './application/asignar-lavadero.use-case.js';
import { ObtenerLavaderoPorIdUseCase } from './application/obtener-lavadero-por-id.use-case.js';
import { ListarTiposPorLavaderoUseCase } from './application/listar-tipos-por-lavadero.use-case.js';
import { CrearLavaderoUseCase } from './application/crear-lavadero.use-case.js';
import { ActualizarLavaderoUseCase } from './application/actualizar-lavadero.use-case.js';
import { ActualizarEstadoLavaderoUseCase } from './application/actualizar-estado-lavadero.use-case.js';
import { CrearTipoLavadoUseCase } from './application/crear-tipo-lavado.use-case.js';
import { ActualizarTipoLavadoUseCase } from './application/actualizar-tipo-lavado.use-case.js';
import { EliminarTipoLavadoUseCase } from './application/eliminar-tipo-lavado.use-case.js';
import { ListarServiciosLavaderoUseCase } from './application/listar-servicios-lavadero.use-case.js';
import { ObtenerMiLavaderoUseCase } from './application/obtener-mi-lavadero.use-case.js';
import { ObtenerGananciasLavaderoUseCase } from './application/obtener-ganancias-lavadero.use-case.js';
import { LavaderosController } from './presentation/lavaderos.controller.js';
import { DatosBancariosModule } from '../datos-bancarios/datos-bancarios.module.js';

@Module({
  imports: [DatosBancariosModule],
  controllers: [LavaderosController],
  providers: [
    ListarLavaderosUseCase,
    AsignarLavaderoUseCase,
    ObtenerLavaderoPorIdUseCase,
    ListarTiposPorLavaderoUseCase,
    CrearLavaderoUseCase,
    ActualizarLavaderoUseCase,
    ActualizarEstadoLavaderoUseCase,
    CrearTipoLavadoUseCase,
    ActualizarTipoLavadoUseCase,
    EliminarTipoLavadoUseCase,
    ListarServiciosLavaderoUseCase,
    ObtenerMiLavaderoUseCase,
    ObtenerGananciasLavaderoUseCase,
    {
      provide: LavaderosRepositorio,
      useClass: SupabaseLavaderosRepositorio,
    },
  ],
  exports: [
    LavaderosRepositorio,
    ListarLavaderosUseCase,
    ObtenerLavaderoPorIdUseCase,
    ListarTiposPorLavaderoUseCase,
    CrearLavaderoUseCase,
    ActualizarLavaderoUseCase,
    CrearTipoLavadoUseCase,
    ActualizarTipoLavadoUseCase,
    EliminarTipoLavadoUseCase,
    ObtenerGananciasLavaderoUseCase,
  ],
})
export class LavaderosModule {}
