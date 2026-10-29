import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';
import { VerificarPagoUseCase } from '../application/verificar-pago.use-case.js';
import { ReintentarPagoUseCase } from '../application/reintentar-pago.use-case.js';
import { ReintentarPagoDto } from './dto/reintentar-pago.dto.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('pagos')
@Roles('cliente', 'admin')
export class PagosController {
  constructor(
    private readonly megapagosClient: MegapagosClient,
    private readonly verificarPagoUseCase: VerificarPagoUseCase,
    private readonly reintentarPagoUseCase: ReintentarPagoUseCase,
  ) {}

  /**
   * Catálogo de bancos disponibles en Colombia para pagar con PSE a través de Megapagos.
   */
  @Get('megapagos/bancos')
  async obtenerBancosPSE() {
    return this.megapagosClient.obtenerBancosPSE();
  }

  /**
   * Bridge HTTP Landing Page: recibe la redirección de Megapagos tras completar o finalizar
   * la transacción en PSE y redirige instantáneamente al deep link de la app móvil
   * (`lavavirtual://pago-completado`), lo que provoca que Safari / WebBrowser se cierre solo.
   */
  @Get('megapagos/retorno')
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'self' 'unsafe-inline' lavavirtual:;")
  @Header('X-Frame-Options', 'DENY')
  @Header('X-Content-Type-Options', 'nosniff')
  retornoMegapagos(
    @Query('servicioId') servicioId?: string,
    @Query('idRequest') idRequest?: string,
    @Query('status') status?: string,
  ): string {
    return this.generarHtmlRetorno(servicioId, idRequest, status);
  }

  /**
   * Variante con parámetro de ruta si Megapagos concatena el idRequest como path.
   */
  @Get('megapagos/retorno/:idRequest')
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'self' 'unsafe-inline' lavavirtual:;")
  @Header('X-Frame-Options', 'DENY')
  @Header('X-Content-Type-Options', 'nosniff')
  retornoMegapagosConPath(
    @Param('idRequest') idRequest: string,
    @Query('servicioId') servicioId?: string,
    @Query('status') status?: string,
  ): string {
    return this.generarHtmlRetorno(servicioId, idRequest, status);
  }

  /**
   * Consulta y sincroniza en tiempo real el estado de pago del servicio.
   */
  @Get('servicio/:id/estado')
  async consultarEstadoPago(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
  ) {
    return this.verificarPagoUseCase.execute(user.id, id, user.role ?? undefined);
  }

  /**
   * Reintenta el pago de un servicio pendiente o fallido sin duplicar la solicitud.
   */
  @Post('servicio/:id/reintentar')
  async reintentarPago(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() body: ReintentarPagoDto,
  ) {
    return this.reintentarPagoUseCase.execute(user.id, id, body, user.role ?? undefined);
  }

  private generarHtmlRetorno(servicioId?: string, idRequest?: string, status?: string): string {
    // Sanitización preventiva permitiendo únicamente caracteres seguros
    const sanitizar = (val?: string) => (val || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const sId = encodeURIComponent(sanitizar(servicioId));
    const reqId = encodeURIComponent(sanitizar(idRequest));
    const st = encodeURIComponent(sanitizar(status));
    const deepLink = `lavavirtual://pago-completado?servicioId=${sId}&idRequest=${reqId}&status=${st}`;

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Redirigiendo a LavaVirtual...</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0;url=${deepLink}">
  <script>
    window.location.href = "${deepLink}";
  </script>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background-color: #0f172a;
      color: #f8fafc;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      margin: 0;
      padding: 20px;
      box-sizing: border-box;
      text-align: center;
    }
    .card {
      background: #1e293b;
      padding: 32px 24px;
      border-radius: 16px;
      max-width: 400px;
      width: 100%;
      box-shadow: 0 10px 25px rgba(0,0,0,0.5);
    }
    h1 {
      font-size: 22px;
      margin-bottom: 8px;
      color: #38bdf8;
    }
    p {
      color: #94a3b8;
      font-size: 15px;
      margin-bottom: 24px;
    }
    .btn {
      display: inline-block;
      background-color: #0284c7;
      color: #ffffff;
      padding: 14px 28px;
      border-radius: 10px;
      text-decoration: none;
      font-weight: 600;
      font-size: 16px;
      transition: background-color 0.2s;
    }
    .btn:hover {
      background-color: #0369a1;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>¡Pago procesado!</h1>
    <p>Redirigiendo automáticamente a LavaVirtual...</p>
    <a href="${deepLink}" class="btn">Volver a la aplicación</a>
  </div>
</body>
</html>`;
  }
}
