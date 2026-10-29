import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PagosRepositorio } from './domain/pago.js';
import { SupabasePagosRepositorio } from './infrastructure/supabase-pagos.repositorio.js';
import { CryptoMegapagosService } from './infrastructure/crypto-megapagos.service.js';
import { MegapagosClient } from './infrastructure/megapagos.client.js';
import { VerificarPagoUseCase } from './application/verificar-pago.use-case.js';
import { ReintentarPagoUseCase } from './application/reintentar-pago.use-case.js';
import { PagosController } from './presentation/pagos.controller.js';

@Module({
  imports: [ConfigModule],
  controllers: [PagosController],
  providers: [
    CryptoMegapagosService,
    MegapagosClient,
    VerificarPagoUseCase,
    ReintentarPagoUseCase,
    {
      provide: PagosRepositorio,
      useClass: SupabasePagosRepositorio,
    },
  ],
  exports: [
    PagosRepositorio,
    CryptoMegapagosService,
    MegapagosClient,
    VerificarPagoUseCase,
    ReintentarPagoUseCase,
  ],
})
export class PagosModule {}
