import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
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
  ],
  providers: [
    // Registrados aquí (no en main.ts) para que también apliquen en las pruebas e2e.
    { provide: APP_PIPE, useFactory: crearValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
