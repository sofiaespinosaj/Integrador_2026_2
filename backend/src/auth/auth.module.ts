import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet } from 'jose';
import { AuthGateway } from './application/auth.gateway.js';
import { AuthService } from './application/auth.service.js';
import { TokenVerifier } from './application/token-verifier.js';
import { EstadoCuentaModule } from '../cuenta/estado-cuenta.module.js';
import { LegalModule } from '../legal/legal.module.js';
import { JwksTokenVerifier } from './infrastructure/jwks-token-verifier.js';
import { SupabaseAuthGateway } from './infrastructure/supabase-auth.gateway.js';
import { AdminController } from './presentation/admin.controller.js';
import { AuthController } from './presentation/auth.controller.js';
import { MeController } from './presentation/me.controller.js';

@Module({
  imports: [LegalModule, EstadoCuentaModule],
  controllers: [AuthController, MeController, AdminController],
  providers: [
    AuthService,
    { provide: AuthGateway, useClass: SupabaseAuthGateway },
    {
      provide: TokenVerifier,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const supabaseUrl = config.getOrThrow<string>('SUPABASE_URL').replace(/\/+$/, '');
        const jwks = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
        return new JwksTokenVerifier(jwks, `${supabaseUrl}/auth/v1`);
      },
    },
  ],
  // AuthGateway: lo usa CuentaModule para borrar el usuario de Auth (HU33).
  exports: [TokenVerifier, AuthGateway],
})
export class AuthModule {}
