import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { OCRModule } from './ocr/ocr.module.js';
import { DiditModule } from './didit/didit.module.js';
import { CuentaModule } from './cuenta/cuenta.module.js';
import { EstadoCuentaModule } from './cuenta/estado-cuenta.module.js';
import { EstadoCuentaGuard } from './cuenta/presentation/estado-cuenta.guard.js';
import { LegalModule } from './legal/legal.module.js';
import { RetencionModule } from './retencion/retencion.module.js';
import { VehiculosModule } from './vehiculos/vehiculos.module.js';
import { PoliticasGuard } from './legal/presentation/politicas.guard.js';
import { RequiereAceptacionGuard } from './legal/presentation/requiere-aceptacion.guard.js';
import { ServiciosModule } from './servicios/servicios.module.js';
import { InspeccionesModule } from './inspecciones/inspecciones.module.js';
import { PerfilFotoModule } from './perfil-foto/perfil-foto.module.js';
import { ReportesComparativoModule } from './reportes-comparativo/reportes-comparativo.module.js';
import { ReportesInicialModule } from './reportes-inicial/reportes-inicial.module.js';
import { LavaderosModule } from './lavaderos/lavaderos.module.js';
import { VerificacionesModule } from './verificaciones/verificaciones.module.js';
import { ChatModule } from './chat/chat.module.js';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module.js';
import { PqrsModule } from './pqrs/pqrs.module.js';
import { DatosBancariosModule } from './datos-bancarios/datos-bancarios.module.js';
import { PagosModule } from './pagos/pagos.module.js';
import { RecordatoriosModule } from './recordatorios/recordatorios.module.js';
import { JwtAuthGuard } from './auth/presentation/guards/jwt-auth.guard.js';
import { RolesGuard } from './auth/presentation/guards/roles.guard.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { crearValidationPipe } from './common/validation.js';
import { validateEnv } from './config/env.validation.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // backend/.env; si no existe, el .env de la raíz del repositorio.
      envFilePath: ['.env', '../.env'],
      validate: validateEnv,
    }),
    // Límites por IP (RNF-05). Solo aplican en las rutas con @UseGuards(ThrottlerGuard) (D-9).
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'pqrs_radicar', ttl: 60_000, limit: 30 },
        { name: 'login', ttl: 15 * 60_000, limit: 5 },
        { name: 'registro', ttl: 60 * 60_000, limit: 10 },
        { name: 'didit_session', ttl: 15 * 60_000, limit: 5 },
        { name: 'simit_consultar', ttl: 15 * 60_000, limit: 5 },
        { name: 'runt_consultar', ttl: 15 * 60_000, limit: 5 },
        { name: 'chat_envio', ttl: 60_000, limit: 30 },
        { name: 'tracking_servicio', ttl: 60_000, limit: 60 },
        // HU21: crear transacciones en Megapagos y consultar su estado.
        { name: 'pagos_iniciar', ttl: 15 * 60_000, limit: 10 },
        { name: 'pagos_consulta', ttl: 60_000, limit: 30 },
        // HU42: cotización y radicación de devolución bancaria.
        { name: 'devoluciones_radicar', ttl: 60_000, limit: 10 },
        // HU41: mutaciones administrativas de dispersión y auditoría bancaria.
        { name: 'admin_mutaciones', ttl: 60_000, limit: 30 },
      ],
      errorMessage: 'Demasiados intentos. Intenta de nuevo en unos minutos',
    }),
    // Tareas programadas (retención de biométricos, HU32).
    ScheduleModule.forRoot(),
    AuthModule,
    OCRModule,
    DiditModule,
    LegalModule,
    RetencionModule,
    VehiculosModule,
    ServiciosModule,
    InspeccionesModule,
    ReportesInicialModule,
    ReportesComparativoModule,
    LavaderosModule,
    VerificacionesModule,
    ChatModule,
    // HU26: panel web de administración (solo lectura).
    AdminDashboardModule,
    // HU30: sistema de PQRS (App móvil y Dashboard).
    PqrsModule,
    // HU21: Pasarela de pagos Megapagos (PSE y Bre-B)
    PagosModule,
    // HU33: estado de la cuenta (lo lee el guard global) y eliminación de cuenta.
    EstadoCuentaModule,
    CuentaModule,
    // HU40: Registro de datos bancarios para dispersión de nómina
    DatosBancariosModule,
    // HU39: Recordatorios predictivos de lavado según historial de uso y clima local
    RecordatoriosModule,
    // HU44: foto de perfil de clientes y conductores (bucket privado perfiles-fotos)
    PerfilFotoModule,
  ],
  providers: [
    // Registrados aquí (no en main.ts) para que también apliquen en las pruebas e2e.
    { provide: APP_PIPE, useFactory: crearValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // Guards globales, en este orden: primero el token, después el estado de la cuenta (HU33: 401 si fue eliminada,
    // 503 si no se puede leer), luego el rol (D-8), la re-aceptación y @RequiereAceptacion (HU32).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: EstadoCuentaGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PoliticasGuard },
    { provide: APP_GUARD, useClass: RequiereAceptacionGuard },
  ],
})
export class AppModule {}
