import { BadRequestException, Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from '../application/cambiar-estado-servicio.use-case.js';
import { RegistrarLlegadaLavaderoUseCase } from '../application/registrar-llegada-lavadero.use-case.js';
import { IniciarLavadoUseCase } from '../application/iniciar-lavado.use-case.js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { TransicionDto } from './dto/transicion.dto.js';
import { IniciarLavadoDto } from './dto/iniciar-lavado.dto.js';

const idValido = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Identificador no válido') });

// HU09 / HU16 — Cambia el estado de un servicio: conductor (el asignado, de a un paso) y admin (asigna, corrige, cancela y
// finaliza). Controlador aparte porque `ServiciosController` es solo de clientes. Rigen TODOS los guards globales
// (sesión, estado de la cuenta, rol, políticas): no usa ningún decorador que los salte. El rol y el actor salen del
// token; el rol `sistema` no llega nunca por HTTP.
@Controller('servicios')
@Roles('conductor', 'admin')
export class TransicionServicioController {
  constructor(
    private readonly cambiarEstado: CambiarEstadoServicioUseCase,
    private readonly registrarLlegada: RegistrarLlegadaLavaderoUseCase,
    private readonly iniciarLavadoUseCase: IniciarLavadoUseCase,
  ) {}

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
}

