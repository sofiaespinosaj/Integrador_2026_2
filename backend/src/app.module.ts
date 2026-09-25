import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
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
    AuthModule,
  ],
  providers: [
    // Registrados aquí (no en main.ts) para que también apliquen en las pruebas e2e.
    { provide: APP_PIPE, useFactory: crearValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // Guards globales, en este orden: primero el token, después el rol (D-8).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
