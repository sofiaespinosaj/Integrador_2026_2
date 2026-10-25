import { Allow } from 'class-validator';

// Cuerpo de PATCH /servicios/:id/reporte-comparativo/angulos/:angulo: «igual» o «pendiente». «con_diferencias» se deriva de las diferencias, no se marca a mano.
export class MarcarAnguloDto {
  @Allow()
  marca?: unknown;
}
