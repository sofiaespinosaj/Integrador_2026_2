import { Allow } from 'class-validator';

// Cuerpo de POST /servicios/:id/reporte-inicial/hallazgos. SOLO estos campos: el autor sale del token y la hora la pone la base; el pipe global
// (whitelist + forbidNonWhitelisted) rechaza cualquier otro campo. Los valores se declaran `unknown` y los valida el caso de uso (tipo del enum
// cerrado, zona aproximada, comentario saneado): lo que llega de afuera nunca se da por bueno.
export class AgregarHallazgoDto {
  @Allow()
  fotoId?: unknown;

  @Allow()
  tipo?: unknown;

  @Allow()
  zona?: unknown;

  @Allow()
  comentario?: unknown;
}
