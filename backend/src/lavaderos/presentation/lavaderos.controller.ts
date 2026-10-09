import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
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

  private extractToken(req: Request): string {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }
    return '';
  }

  /**
   * GET /lavaderos
   * Lista todos los lavaderos activos.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  async listar(@Req() req: Request): Promise<LavaderoSalidaDto[]> {
    const token = this.extractToken(req);
    const lavaderos = await this.listarLavaderos.execute(token);
    return lavaderos.map(LavaderoSalidaDto.fromEntity);
  }

  /**
   * POST /lavaderos/asignar
   * Devuelve un lavadero basado en la elección manual o el cálculo de distancia.
   */
  @Post('asignar')
  @HttpCode(HttpStatus.OK)
  async asignar(@Req() req: Request, @Body() dto: AsignarLavaderoDto): Promise<LavaderoSalidaDto> {
    const token = this.extractToken(req);
    const lavadero = await this.asignarLavadero.execute(
      token,
      dto.lavaderoId,
      dto.latitud,
      dto.longitud,
    );
    return LavaderoSalidaDto.fromEntity(lavadero);
  }
}
