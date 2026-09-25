import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
})
export class AppModule {}
