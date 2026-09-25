import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // 0.0.0.0 para que el celular (Expo Go) llegue por la IP de la red local.
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
await bootstrap();
