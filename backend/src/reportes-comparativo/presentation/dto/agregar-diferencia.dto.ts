import { Allow } from 'class-validator';

// Cuerpo de POST /servicios/:id/reporte-comparativo/diferencias: una diferencia que agrega el conductor a mano. Los valida el caso de uso.
export class AgregarDiferenciaDto {
  @Allow()
  angulo?: unknown;

  @Allow()
  tipo?: unknown;

  @Allow()
  hallazgoInicialId?: unknown;

  @Allow()
  comentario?: unknown;
}
