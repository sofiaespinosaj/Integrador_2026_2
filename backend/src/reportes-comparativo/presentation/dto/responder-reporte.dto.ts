import { Allow } from 'class-validator';

// Cuerpo de POST /servicios/:id/reporte-comparativo/responder: la decisión del cliente. SOLO estos campos (el pipe global rechaza cualquier otro). Se declaran `unknown` y los
// valida el caso de uso: decision = «validar» | «desacuerdo»; comentario (≤ 500, obligatorio si hay desacuerdo); marcas = [{ diferenciaId, comentario? }] (≤ 50).
export class ResponderReporteDto {
  @Allow()
  decision?: unknown;

  @Allow()
  comentario?: unknown;

  @Allow()
  marcas?: unknown;
}
