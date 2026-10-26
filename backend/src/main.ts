import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { origenesPermitidos } from './admin-dashboard/domain/cors.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // HU26: CORS solo para el panel web (DASHBOARD_ORIGIN, lista blanca). Sin valor, queda apagado como antes.
  const origenes = origenesPermitidos(process.env.DASHBOARD_ORIGIN);
  if (origenes.length > 0) {
    app.enableCors({
      origin: origenes,
      methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    });
  }
  // 0.0.0.0 para que el celular (Expo Go) llegue por la IP de la red local.
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
await bootstrap();
