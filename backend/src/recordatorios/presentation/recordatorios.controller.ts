import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { ActualizarPreferenciaRecordatoriosDto } from './dto/actualizar-preferencia.dto.js';
import { SupabaseRecordatoriosRepository } from '../infrastructure/supabase-recordatorios.repository.js';
import { EvaluarRecordatoriosUseCase } from '../application/evaluar-recordatorios.use-case.js';

const idValido = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador no válido'),
});

@Controller('recordatorios')
export class RecordatoriosController {
  constructor(
    private readonly repo: SupabaseRecordatoriosRepository,
    private readonly evaluarUseCase: EvaluarRecordatoriosUseCase,
  ) {}

  /**
   * Obtiene la preferencia de recordatorios del usuario actual.
   */
  @Get('preferencia')
  @Roles('cliente')
  async obtenerPreferencia(@CurrentUser() user: AuthUser) {
    const recibir = await this.repo.obtenerPreferencia(user.id);
    return { recibir_recordatorios_lavado: recibir };
  }

  /**
   * Actualiza la preferencia de recibir recordatorios predictivos.
   */
  @Patch('preferencia')
  @Roles('cliente')
  async actualizarPreferencia(
    @CurrentUser() user: AuthUser,
    @Body() dto: ActualizarPreferenciaRecordatoriosDto,
  ) {
    const ok = await this.repo.actualizarPreferencia(
      user.id,
      dto.recibir_recordatorios_lavado,
    );
    if (!ok) {
      throw new BadRequestException('No se pudo actualizar la preferencia de recordatorios');
    }
    return {
      exito: true,
      recibir_recordatorios_lavado: dto.recibir_recordatorios_lavado,
    };
  }

  /**
   * Lista los recordatorios predictivos recibidos por el usuario actual.
   */
  @Get('mis-recordatorios')
  @Roles('cliente')
  async misRecordatorios(@CurrentUser() user: AuthUser) {
    return this.repo.obtenerRecordatoriosPorUsuario(user.id);
  }

  /**
   * Marca un recordatorio como leído.
   */
  @Patch(':id/leer')
  @Roles('cliente')
  async marcarLeida(
    @CurrentUser() user: AuthUser,
    @Param('id', idValido) id: string,
  ) {
    const ok = await this.repo.marcarLeida(id, user.id);
    return { exito: ok };
  }

  /**
   * Disparador manual para evaluación predictiva (útil para pruebas o tareas administrativas).
   */
  @Post('ejecutar-evaluacion')
  @HttpCode(HttpStatus.OK)
  @Roles('admin')
  async ejecutarEvaluacion() {
    const resumen = await this.evaluarUseCase.ejecutar();
    return { exito: true, resumen };
  }
}
