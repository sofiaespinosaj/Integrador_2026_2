import { Allow } from 'class-validator';

// Cuerpo de POST /servicios/:id/reporte-inicial/responder: el cliente acepta (con o sin correcciones) o no está de acuerdo. SOLO estos campos: quién
// responde sale del token y la hora, la versión aceptada y la ronda las pone la base. Se declaran `unknown` y los valida el caso de uso
// (tipos, topes de cantidad, textos saneados).
export class ResponderReporteDto {
  @Allow()
  aceptar?: unknown;

  @Allow()
  comentario?: unknown;

  @Allow()
  marcas?: unknown;

  @Allow()
  agregados?: unknown;
}
