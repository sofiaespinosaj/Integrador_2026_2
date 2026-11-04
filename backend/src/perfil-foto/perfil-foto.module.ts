import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BorrarFotoPerfil } from './application/borrar-foto-perfil.js';
import { CambiarMiFotoUseCase } from './application/cambiar-mi-foto.use-case.js';
import { ObtenerConductorAsignadoUseCase } from './application/obtener-conductor-asignado.use-case.js';
import { CerrojoPorUsuario } from './application/cerrojo-por-usuario.js';
import { ObtenerMiFotoUseCase } from './application/obtener-mi-foto.use-case.js';
import { FotoObligatoriaConductor } from './application/foto-obligatoria-conductor.js';
import {
  AlmacenFotosPerfil,
  ConfiguracionFotoConductor,
  ConfiguracionResumen,
  ConsultaFotosConductores,
  LecturaServicioConductor,
  LimitadorCambios,
  LimitadorLecturas,
  PerfilDeUsuario,
  RepositorioFotosPerfil,
  ResumenRegulatorioConductor,
} from './application/puertos.js';
import { QuitarMiFotoUseCase } from './application/quitar-mi-foto.use-case.js';
import { ConfiguracionFotoConductorEntorno } from './infrastructure/configuracion-foto-conductor-entorno.js';
import { ConfiguracionResumenEntorno } from './infrastructure/configuracion-resumen-entorno.js';
import { LimitadorCambiosEnMemoria } from './infrastructure/limitador-cambios-en-memoria.js';
import { LimitadorLecturasEnMemoria } from './infrastructure/limitador-lecturas-en-memoria.js';
import { ResumenRegulatorioReal } from './infrastructure/resumen-regulatorio.real.js';
import { SupabaseAlmacenFotosPerfil } from './infrastructure/supabase-almacen-fotos-perfil.js';
import { SupabaseConsultaFotosConductores } from './infrastructure/supabase-consulta-fotos-conductores.js';
import { SupabaseLecturaServicioConductor } from './infrastructure/supabase-lectura-servicio-conductor.js';
import { SupabasePerfilDeUsuario } from './infrastructure/supabase-perfil-de-usuario.js';
import { SupabaseRepositorioFotosPerfil } from './infrastructure/supabase-repositorio-fotos-perfil.js';
import { ConductorAsignadoController } from './presentation/conductor-asignado.controller.js';
import { FotoPerfilController } from './presentation/foto-perfil.controller.js';

// HU44 — Foto de perfil de clientes y conductores. Registrar este módulo en AppModule es el aviso A-3.
// Exporta BorrarFotoPerfil: la eliminación de cuenta (HU33, T-25) lo usa para borrar la foto antes de anonimizar.
@Module({
  imports: [ConfigModule],
  controllers: [FotoPerfilController, ConductorAsignadoController],
  exports: [BorrarFotoPerfil, FotoObligatoriaConductor],
  providers: [
    // RF-15: foto obligatoria del conductor, detrás del interruptor FOTO_CONDUCTOR_OBLIGATORIA (apagado por defecto).
    { provide: ConsultaFotosConductores, useClass: SupabaseConsultaFotosConductores },
    { provide: ConfiguracionFotoConductor, useClass: ConfiguracionFotoConductorEntorno },
    FotoObligatoriaConductor,
    { provide: AlmacenFotosPerfil, useClass: SupabaseAlmacenFotosPerfil },
    { provide: RepositorioFotosPerfil, useClass: SupabaseRepositorioFotosPerfil },
    { provide: PerfilDeUsuario, useClass: SupabasePerfilDeUsuario },
    { provide: LecturaServicioConductor, useClass: SupabaseLecturaServicioConductor },
    // Resumen de verificación del conductor (HU44, RF-09, D-14): REAL, a partir de verificaciones_conductor (solo si Policía, SIMIT y RUNT
    // están aprobados). Para otra fuente (HU27/HU34/HU35) se cambia SOLO esta línea. El interruptor RESUMEN_REGULATORIO_ACTIVO (apagado por
    // defecto) decide si se calcula.
    { provide: ResumenRegulatorioConductor, useClass: ResumenRegulatorioReal },
    { provide: ConfiguracionResumen, useClass: ConfiguracionResumenEntorno },
    // Cupo de cambios por usuario, en memoria (ver limitador-cambios-en-memoria.ts: se reinicia con el contenedor).
    { provide: LimitadorCambios, useFactory: () => new LimitadorCambiosEnMemoria() },
    // Cupo de lecturas por usuario y minuto, en memoria.
    { provide: LimitadorLecturas, useFactory: () => new LimitadorLecturasEnMemoria() },
    // Una operación de foto a la vez por usuario (subir y quitar comparten el cerrojo).
    { provide: CerrojoPorUsuario, useFactory: () => new CerrojoPorUsuario() },
    {
      provide: BorrarFotoPerfil,
      useFactory: (almacen: AlmacenFotosPerfil, repositorio: RepositorioFotosPerfil) => new BorrarFotoPerfil(almacen, repositorio),
      inject: [AlmacenFotosPerfil, RepositorioFotosPerfil],
    },
    ObtenerMiFotoUseCase,
    CambiarMiFotoUseCase,
    QuitarMiFotoUseCase,
    ObtenerConductorAsignadoUseCase,
  ],
})
export class PerfilFotoModule {}
