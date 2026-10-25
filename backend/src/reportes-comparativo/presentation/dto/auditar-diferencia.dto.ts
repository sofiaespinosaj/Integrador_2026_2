import { Allow } from 'class-validator';

// Cuerpo de PATCH /servicios/:id/reporte-comparativo/diferencias/:diferenciaId: confirmar, corregir, descartar o reabrir. SOLO estos campos (el pipe global
// rechaza cualquier otro). Se declaran `unknown` y los valida el caso de uso.
export class AuditarDiferenciaDto {
  @Allow()
  accion?: unknown;

  @Allow()
  tipoFinal?: unknown;

  @Allow()
  hallazgoInicialId?: unknown;

  @Allow()
  comentario?: unknown;
}
