import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { CryptoBancarioService } from './application/crypto-bancario.service.js';
import { DatosBancariosService } from './application/datos-bancarios.service.js';
import { DatosBancariosController } from './presentation/datos-bancarios.controller.js';

@Module({
  imports: [ConfigModule, AuthModule],
  controllers: [DatosBancariosController],
  providers: [CryptoBancarioService, DatosBancariosService],
  exports: [DatosBancariosService, CryptoBancarioService],
})
export class DatosBancariosModule {}
