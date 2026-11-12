import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';
import { VerificarPagoUseCase } from '../application/verificar-pago.use-case.js';
import { ReintentarPagoUseCase } from '../application/reintentar-pago.use-case.js';
import { ProcesarRetornoUseCase, type ResultadoRetorno } from '../application/procesar-retorno.use-case.js';
import { DatosPagoDto } from './dto/datos-pago.dto.js';

// Esquema de la app móvil (frontend/app.json → expo.scheme). La ruta pago-completado existe en frontend/src/app.
export const DEEP_LINK_PAGO = 'lavacarti://pago-completado';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

const TEXTOS_RETORNO: Record<ResultadoRetorno['estado'], { titulo: string; detalle: string }> = {
  pagado: { titulo: '¡Pago aprobado!', detalle: 'Tu servicio quedó confirmado. Estamos buscando conductor.' },
  pendiente: { titulo: 'Pago en verificación', detalle: 'Tu banco aún no confirma el pago. Te avisaremos en la app.' },
  fallido: { titulo: 'Pago no aprobado', detalle: 'La transacción no se completó. Puedes reintentar desde la app.' },
  reembolsado: { titulo: 'Pago reembolsado', detalle: 'Revisa el detalle del servicio en la app.' },
  desconocido: { titulo: 'Volviendo a LavaVirtual', detalle: 'Revisa el estado de tu pago en la app.' },
};

// Sin <script>: el meta refresh y el enlace bastan para volver a la app.
const CSP_RETORNO = "default-src 'none'; style-src 'unsafe-inline'";

const SIN_OTROS_LIMITES = {
  login: true,
  registro: true,
  didit_session: true,
  simit_consultar: true,
  runt_consultar: true,
  chat_envio: true,
  tracking_servicio: true,
  pqrs_radicar: true,
  devoluciones_radicar: true,
  admin_mutaciones: true,
} as const;

@Controller('pagos')
@Roles('cliente', 'admin')
export class PagosController {
  private readonly logger = new Logger(PagosController.name);

  constructor(
    private readonly megapagosClient: MegapagosClient,
    private readonly verificarPagoUseCase: VerificarPagoUseCase,
    private readonly reintentarPagoUseCase: ReintentarPagoUseCase,
    private readonly procesarRetornoUseCase: ProcesarRetornoUseCase,
  ) {}

  // Catálogo de bancos PSE (en caché 6 h en el cliente de Megapagos).
  @Get('megapagos/bancos')
  async obtenerBancosPSE() {
    return this.megapagosClient.obtenerBancosPSE();
  }

  // Megapagos redirige aquí al terminar en PSE (externalurl = MEGAPAGOS_RETURN_URL/<idRequest>). Público: el navegador del
  // pagador no lleva token. Sincroniza el intento con /transaction/get-info y devuelve a la app con el deep link.
  @Get('megapagos/retorno/:idRequest')
  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ ...SIN_OTROS_LIMITES, pagos_iniciar: true })
  @Throttle({ pagos_consulta: { ttl: 60_000, limit: 30 } })
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', CSP_RETORNO)
  @Header('X-Frame-Options', 'DENY')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'no-store')
  async retornoMegapagos(@Param('idRequest') idRequest: string): Promise<string> {
    return this.generarHtmlRetorno(await this.procesarRetorno(idRequest));
  }

  // Variante por si la pasarela envía el idRequest como parámetro de consulta.
  @Get('megapagos/retorno')
  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ ...SIN_OTROS_LIMITES, pagos_iniciar: true })
  @Throttle({ pagos_consulta: { ttl: 60_000, limit: 30 } })
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', CSP_RETORNO)
  @Header('X-Frame-Options', 'DENY')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'no-store')
  async retornoMegapagosConQuery(@Query('idRequest') idRequest?: string): Promise<string> {
    return this.generarHtmlRetorno(await this.procesarRetorno(idRequest));
  }

  @Get('servicio/:id/estado')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ ...SIN_OTROS_LIMITES, pagos_iniciar: true })
  @Throttle({ pagos_consulta: { ttl: 60_000, limit: 30 } })
  async consultarEstadoPago(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.verificarPagoUseCase.execute(user.id, id, user.role ?? undefined);
  }

  // Reintenta el pago de un servicio pendiente o fallido sin duplicar la solicitud.
  @Post('servicio/:id/reintentar')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ ...SIN_OTROS_LIMITES, pagos_consulta: true })
  @Throttle({ pagos_iniciar: { ttl: 15 * 60_000, limit: 10 } })
  async reintentarPago(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() body: DatosPagoDto,
  ) {
    return this.reintentarPagoUseCase.execute(user.id, id, body, user.role ?? undefined);
  }

  // Si la sincronización falla, la página igual devuelve a la app: allí se vuelve a consultar.
  private async procesarRetorno(idRequest?: string): Promise<ResultadoRetorno> {
    try {
      return await this.procesarRetornoUseCase.execute(idRequest);
    } catch (error) {
      this.logger.warn(`Retorno de Megapagos sin sincronizar: ${(error as Error).message}`);
      return { servicioId: null, estado: 'desconocido' };
    }
  }

  // Solo se interpolan valores propios (uuid de la base y estados fijos): nada de lo que llega en la URL.
  private generarHtmlRetorno({ servicioId, estado }: ResultadoRetorno): string {
    const parametros = new URLSearchParams({ estado, ...(servicioId ? { servicioId } : {}) });
    const deepLink = `${DEEP_LINK_PAGO}?${parametros.toString()}`.replace(/&/g, '&amp;');
    const { titulo, detalle } = TEXTOS_RETORNO[estado];

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>${titulo} · LavaVirtual</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="2;url=${deepLink}">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: #0f172a;
      color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0;
      padding: 20px; box-sizing: border-box; text-align: center; }
    .card { background: #1e293b; padding: 32px 24px; border-radius: 16px; max-width: 400px; width: 100%; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.3); }
    h1 { font-size: 22px; margin-bottom: 8px; color: #38bdf8; }
    p { color: #94a3b8; font-size: 15px; margin-bottom: 24px; line-height: 1.5; }
    .btn { display: inline-block; background-color: #0284c7; color: #ffffff; padding: 14px 28px; border-radius: 10px;
      text-decoration: none; font-weight: 600; font-size: 16px; }
    .hint { font-size: 13px; color: #64748b; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size: 44px; margin-bottom: 12px;">${estado === 'pagado' ? '✅' : estado === 'fallido' ? '❌' : '⏳'}</div>
    <h1>${titulo}</h1>
    <p>${detalle}</p>
    <a href="${deepLink}" class="btn">Volver a la aplicación</a>
    <p class="hint">Si la aplicación no se abre automáticamente, presiona el botón o cierra esta ventana para continuar.</p>
  </div>
</body>
</html>`;
  }
}
