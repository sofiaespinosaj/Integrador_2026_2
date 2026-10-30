import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import { EnviarMensajeUseCase } from '../application/enviar-mensaje.use-case.js';
import { ListarMensajesUseCase } from '../application/listar-mensajes.use-case.js';
import { MarcarLeidoUseCase } from '../application/marcar-leido.use-case.js';
import { ObtenerEstadoChatUseCase } from '../application/obtener-estado-chat.use-case.js';
import { EnviarMensajeDto } from './dto/enviar-mensaje.dto.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('servicios/:id/chat')
@Roles('cliente', 'conductor', 'admin')
export class ChatController {
  constructor(
    private readonly obtenerEstado: ObtenerEstadoChatUseCase,
    private readonly listar: ListarMensajesUseCase,
    private readonly enviar: EnviarMensajeUseCase,
    private readonly marcarLeido: MarcarLeidoUseCase,
  ) {}

  @Get('estado')
  consultarEstado(
    @Param('id', idValido) servicioId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.obtenerEstado.execute(servicioId, user.id, user.role ?? '');
  }

  @Get()
  obtenerHistorialYEstado(
    @Param('id', idValido) servicioId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.listar.execute(servicioId, user.id, user.role ?? '');
  }

  @Post('mensajes')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, pagos_iniciar: true, pagos_consulta: true })
  @Throttle({ chat_envio: { ttl: 60_000, limit: 30 } })
  enviarMensaje(
    @Param('id', idValido) servicioId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: EnviarMensajeDto,
  ) {
    return this.enviar.execute(
      servicioId,
      user.id,
      user.role ?? '',
      dto.contenido,
    );
  }

  @Patch('leido')
  actualizarLeido(
    @Param('id', idValido) servicioId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marcarLeido.execute(servicioId, user.id);
  }
}
