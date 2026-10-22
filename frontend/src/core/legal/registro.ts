import type { RolRegistrable } from '@/features/auth/domain/tipos';
import type { TipoDocumento } from './documentos';

// Documentos que se aceptan al registrarse, por rol: los mismos que exige la API (RF-08, RF-09).
export const DOCUMENTOS_REGISTRO: Record<RolRegistrable, readonly TipoDocumento[]> = {
  cliente: ['terminos', 'privacidad'],
  conductor: ['terminos_conductor', 'privacidad', 'antecedentes'],
  lavadero: ['terminos', 'privacidad'],
};

// ¿Marcó todas las casillas de su rol?
export function aceptoTodo(rol: RolRegistrable | null, marcadas: ReadonlySet<TipoDocumento>): boolean {
  return rol !== null && DOCUMENTOS_REGISTRO[rol].every((tipo) => marcadas.has(tipo));
}
