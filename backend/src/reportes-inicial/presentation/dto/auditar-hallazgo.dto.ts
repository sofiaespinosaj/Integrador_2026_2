import { Allow } from 'class-validator';

// Cuerpo de PATCH /servicios/:id/reporte-inicial/hallazgos/:hallazgoId: confirmar o descartar y/o comentar. SOLO estos campos (el pipe global
// rechaza cualquier otro). Se declaran `unknown` y los valida el caso de uso.
export class AuditarHallazgoDto {
  @Allow()
  estado?: unknown;

  @Allow()
  comentario?: unknown;
}
