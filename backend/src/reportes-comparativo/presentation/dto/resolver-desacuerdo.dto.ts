import { Allow } from 'class-validator';

// Cuerpo de POST /servicios/:id/reporte-comparativo/resolver: el motivo con el que el administrador resuelve un desacuerdo (10 a 500 caracteres). SOLO este campo;
// lo valida el caso de uso.
export class ResolverDesacuerdoDto {
  @Allow()
  motivo?: unknown;
}
