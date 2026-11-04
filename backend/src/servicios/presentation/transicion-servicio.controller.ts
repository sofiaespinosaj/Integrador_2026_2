import {
  BadRequestException,
  HttpException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CambiarEstadoServicioUseCase } from '../application/cambiar-estado-servicio.use-case.js';
import { RegistrarLlegadaLavaderoUseCase } from '../application/registrar-llegada-lavadero.use-case.js';
import { IniciarLavadoUseCase } from '../application/iniciar-lavado.use-case.js';
import { RegistrarEvidenciaAdicionalUseCase } from '../application/registrar-evidencia-adicional.use-case.js';
import { FinalizarLavadoUseCase } from '../application/finalizar-lavado.use-case.js';
import { ListarEvidenciasClienteUseCase } from '../application/listar-evidencias-cliente.use-case.js';
import { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { TransicionDto } from './dto/transicion.dto.js';
import { IniciarLavadoDto } from './dto/iniciar-lavado.dto.js';
import { EvidenciaAdicionalDto } from './dto/evidencia-adicional.dto.js';
import { FinalizarLavadoDto } from './dto/finalizar-lavado.dto.js';
import { ConfirmarEntregaDto } from './dto/confirmar-entrega.dto.js';
import { FinalizarServicioConformeUseCase } from '../application/finalizar-servicio-conforme.use-case.js';
import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU09 / HU16 — Cambia el estado de un servicio: conductor (el asignado, de a un paso) y admin (asigna, corrige, cancela y
// finaliza). Controlador aparte porque `ServiciosController` es solo de clientes. Rigen TODOS los guards globales
// (sesión, estado de la cuenta, rol, políticas): no usa ningún decorador que los salte. El rol y el actor salen del
// token; el rol `sistema` no llega nunca por HTTP.
@Controller('servicios')
@Roles('conductor', 'admin')
export class TransicionServicioController {
  private readonly limitadorEntrega = new LimitadorSubidas(10, 60_000);

  constructor(
    private readonly cambiarEstado: CambiarEstadoServicioUseCase,
    private readonly registrarLlegada: RegistrarLlegadaLavaderoUseCase,
    private readonly iniciarLavadoUseCase: IniciarLavadoUseCase,
    private readonly registrarEvidenciaAdicionalUseCase: RegistrarEvidenciaAdicionalUseCase,
    private readonly finalizarLavadoUseCase: FinalizarLavadoUseCase,
    private readonly evidenciasRepo: EvidenciasLavadoRepositorio,
    private readonly listarEvidenciasClienteUseCase: ListarEvidenciasClienteUseCase,
    private readonly finalizarServicioConformeUseCase: FinalizarServicioConformeUseCase,
  ) {}

  // HU22: Consulta de ganancias acumuladas y liquidaciones del conductor
  @Get('conductor/mis-ganancias')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor')
  obtenerMisGanancias(@CurrentUser() user: AuthUser) {
    return this.finalizarServicioConformeUseCase.obtenerGananciasConductor(user.id);
  }

  // 200 (no 201): no crea un recurso, y repetirla responde «idempotente» en vez de fallar.
  @Post(':id/transicion')
  @HttpCode(HttpStatus.OK)
  transicion(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string, @Body() dto: TransicionDto) {
    return this.cambiarEstado.execute({
      servicioId: id,
      estadoEsperado: dto.estadoEsperado,
      estadoDestino: dto.estadoDestino,
      // El RolesGuard ya dejó pasar solo a conductor y admin.
      rol: user.role as 'conductor' | 'admin',
      actorId: user.id,
      motivo: dto.motivo,
      conductorId: dto.conductorId,
    });
  }

  // HU22: Confirma entrega conforme y finaliza el servicio, cerrando canales y acreditando saldos para nómina
  @Post(':id/confirmar-entrega')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor')
  confirmarEntrega(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() dto: ConfirmarEntregaDto,
  ) {
    const limite = this.limitadorEntrega.intentar(user.id);
    if (!limite.permitido) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Demasiados intentos de confirmación de entrega. Intenta de nuevo en unos momentos.',
          esperaSegundos: limite.esperaSegundos,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return this.finalizarServicioConformeUseCase.execute({
      servicioId: id,
      conductorUserId: user.id,
      coordenadas: dto,
    });
  }

  // HU16: Registro de llegada al lavadero aliado (en_camino_lavadero -> en_lavadero)
  @Post(':id/llegada-lavadero')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor')
  llegadaLavadero(@CurrentUser() user: AuthUser, @Param('id', idValido) id: string) {
    return this.registrarLlegada.execute({
      servicioId: id,
      conductorUserId: user.id,
    });
  }

  // HU16: Inicio de lavado con persistencia de evidencias fotográficas (en_lavadero -> lavado_en_proceso)
  @Post(':id/iniciar-lavado')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor')
  iniciarLavado(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() dto: IniciarLavadoDto,
  ) {
    return this.iniciarLavadoUseCase.execute({
      servicioId: id,
      conductorUserId: user.id,
      evidencias: dto.evidencias,
    });
  }

  // HU16: Registro de evidencia adicional durante lavado_en_proceso
  @Post(':id/evidencia-adicional')
  @HttpCode(HttpStatus.CREATED)
  @Roles('conductor')
  evidenciaAdicional(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() dto: EvidenciaAdicionalDto,
  ) {
    return this.registrarEvidenciaAdicionalUseCase.execute({
      servicioId: id,
      conductorUserId: user.id,
      tipo: dto.tipo,
      archivoPath: dto.archivoPath,
      nota: dto.nota,
    });
  }

  // HU16: Finalización de lavado con foto obligatoria (lavado_en_proceso -> lavado_terminado)
  @Post(':id/finalizar-lavado')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor')
  finalizarLavado(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
    @Body() dto: FinalizarLavadoDto,
  ) {
    return this.finalizarLavadoUseCase.execute({
      servicioId: id,
      conductorUserId: user.id,
      archivoPath: dto.archivoPath,
      nota: dto.nota,
    });
  }

  // HU16 / HU17: Consulta de evidencias registradas para el servicio (conductor, admin y cliente)
  @Get(':id/evidencias')
  @HttpCode(HttpStatus.OK)
  @Roles('conductor', 'admin', 'cliente')
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true, registro: true, didit_session: true, simit_consultar: true, runt_consultar: true, chat_envio: true, pagos_iniciar: true, pagos_consulta: true })
  @Throttle({ tracking_servicio: { ttl: 60_000, limit: 60 } })
  async listarEvidencias(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
  ) {
    if (user.role === 'cliente') {
      return this.listarEvidenciasClienteUseCase.execute(user.id, id);
    }

    if (user.role === 'conductor') {
      const verificacion = await this.evidenciasRepo.verificarConductorAsignado(id, user.id);
      if (verificacion.estado === null) {
        throw new NotFoundException('Servicio no encontrado');
      }
      if (!verificacion.asignado) {
        throw new ForbiddenException('No tienes autorización para consultar evidencias de este servicio');
      }
    }

    return this.evidenciasRepo.listarPorServicio(id);
  }
}
