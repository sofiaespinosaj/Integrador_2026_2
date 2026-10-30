import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PagosRepositorio } from './domain/pago.js';
import { SupabasePagosRepositorio } from './infrastructure/supabase-pagos.repositorio.js';
import { CryptoMegapagosService } from './infrastructure/crypto-megapagos.service.js';
import { MegapagosClient } from './infrastructure/megapagos.client.js';
import { ConciliacionPagosCron } from './infrastructure/conciliacion-pagos.cron.js';
import { SincronizarPagoService } from './application/sincronizar-pago.service.js';
import { IniciarPagoService } from './application/iniciar-pago.service.js';
import { VerificarPagoUseCase } from './application/verificar-pago.use-case.js';
import { ReintentarPagoUseCase } from './application/reintentar-pago.use-case.js';
import { ProcesarRetornoUseCase } from './application/procesar-retorno.use-case.js';
import { PagosController } from './presentation/pagos.controller.js';

@Module({
  imports: [ConfigModule],
  controllers: [PagosController],
  providers: [
    CryptoMegapagosService,
    MegapagosClient,
    SincronizarPagoService,
    IniciarPagoService,
    VerificarPagoUseCase,
    ReintentarPagoUseCase,
    ProcesarRetornoUseCase,
    ConciliacionPagosCron,
    { provide: PagosRepositorio, useClass: SupabasePagosRepositorio },
  ],
  // Servicios (POST /servicios/con-pago) inicia el pago al agendar.
  exports: [IniciarPagoService],
})
export class PagosModule {}
