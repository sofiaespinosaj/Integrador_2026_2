import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';

export interface EvidenciaLavadoClienteDto {
  id: string;
  servicioId: string;
  tipo: string;
  urlFirmada?: string;
  nota: string | null;
  creadoAt?: string;
}

// HU17 — Consulta de evidencias de lavado para el cliente dueño del servicio.
// Protección Anti-IDOR: Si el servicio no existe o pertenece a otro cliente, responde 404 MSG_NO_ENCONTRADO.
// Solo retorna evidencias con publicado: true y con URLs firmadas temporales generadas por el repositorio.
@Injectable()
export class ListarEvidenciasClienteUseCase {
  constructor(
    private readonly serviciosRepo: ServiciosRepositorio,
    private readonly evidenciasRepo: EvidenciasLavadoRepositorio,
  ) {}

  async execute(userId: string, servicioId: string): Promise<EvidenciaLavadoClienteDto[]> {
    const cliente = await this.serviciosRepo.buscarClientePorUsuario(userId);
    if (!cliente) {
      throw new ForbiddenException(MSG_SIN_PERFIL);
    }

    const servicio = await this.serviciosRepo.buscarDetalle(servicioId, cliente.id);
    if (!servicio) {
      throw new NotFoundException(MSG_NO_ENCONTRADO);
    }

    const evidencias = await this.evidenciasRepo.listarPorServicio(servicioId);

    return evidencias
      .filter((ev) => ev.publicado)
      .map((ev) => ({
        id: ev.id,
        servicioId: ev.servicioId,
        tipo: ev.tipo,
        urlFirmada:
          ev.urlFirmada &&
          (ev.urlFirmada.startsWith('http://') || ev.urlFirmada.startsWith('https://'))
            ? ev.urlFirmada
            : undefined,
        nota: ev.nota,
        creadoAt: ev.creadoAt,
      }));
  }
}
