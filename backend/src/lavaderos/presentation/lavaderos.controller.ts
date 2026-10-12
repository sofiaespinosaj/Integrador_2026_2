import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ListarLavaderosUseCase } from '../application/listar-lavaderos.use-case.js';
import { AsignarLavaderoUseCase } from '../application/asignar-lavadero.use-case.js';
import { AsignarLavaderoDto } from './dto/asignar-lavadero.dto.js';
import { LavaderoSalidaDto } from './dto/lavadero-salida.dto.js';

@Controller('lavaderos')
export class LavaderosController {
  constructor(
    private readonly listarLavaderos: ListarLavaderosUseCase,
    private readonly asignarLavadero: AsignarLavaderoUseCase,
  ) {}

  private extractToken(authHeader?: string, req?: Request): string {
    const header = authHeader || req?.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      return header.substring(7);
    }
    return header || '';
  }

  /**
   * GET /lavaderos
   * Lista todos los lavaderos activos.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  async listar(
    @Headers('authorization') authHeader?: string,
    @Req() req?: Request,
  ): Promise<LavaderoSalidaDto[]> {
    const token = this.extractToken(authHeader, req);
    const lavaderos = await this.listarLavaderos.execute(token);
    return lavaderos.map(LavaderoSalidaDto.fromEntity);
  }

  /**
   * POST /lavaderos/asignar
   * Devuelve un lavadero basado en la elección manual o el cálculo de distancia.
   */
  @Post('asignar')
  @HttpCode(HttpStatus.OK)
  async asignar(
    @Headers('authorization') authHeader: string | undefined,
    @Req() req: Request,
    @Body() dto: AsignarLavaderoDto,
  ): Promise<LavaderoSalidaDto> {
    const token = this.extractToken(authHeader, req);
    const lavadero = await this.asignarLavadero.execute(
      token,
      dto.lavaderoId,
      dto.latitud,
      dto.longitud,
    );
    return LavaderoSalidaDto.fromEntity(lavadero);
  }
}
