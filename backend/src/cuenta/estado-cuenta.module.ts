import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EstadoCuentaRepository } from './application/estado-cuenta.repository.js';
import { SupabaseEstadoCuentaRepository } from './infrastructure/supabase-estado-cuenta.repository.js';

// Solo la lectura del estado de la cuenta. Es un módulo aparte para que AuthModule (login y /me) y el guard global
// la usen sin una dependencia circular con CuentaModule (que necesita AuthGateway).
@Module({
  imports: [ConfigModule],
  providers: [{ provide: EstadoCuentaRepository, useClass: SupabaseEstadoCuentaRepository }],
  exports: [EstadoCuentaRepository],
})
export class EstadoCuentaModule {}
