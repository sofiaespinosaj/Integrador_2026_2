import { LIMITE_COMENTARIO, OPCIONES_TIPO } from '@/features/reporte-inicial/domain/formulario';
import { TIPOS_DANO, type EntradaAuditoria, type EntradaDiferencia, type TipoDano } from './tipos';

// HU19 · T38 — Reglas del formulario «Agregar diferencia» y de la corrección de una diferencia. PURO: aquí se decide si el formulario es válido y qué se manda; la
// pantalla solo pinta. El servidor vuelve a validar todo.

export { LIMITE_COMENTARIO, OPCIONES_TIPO };

export interface FormularioDiferencia {
  tipo: string | null;
  // Hallazgo del reporte inicial que ya mostraba este daño («ya estaba»); opcional.
  hallazgoInicialId: string | null;
  comentario: string;
}

const esTipo = (t: unknown): t is TipoDano => typeof t === 'string' && (TIPOS_DANO as readonly string[]).includes(t);

export function validarFormularioDiferencia(f: FormularioDiferencia): { valido: boolean; error: string | null } {
  if (!esTipo(f.tipo)) return { valido: false, error: 'Elige el tipo de daño.' };
  if (f.comentario.trim().length > LIMITE_COMENTARIO) return { valido: false, error: `El comentario puede tener hasta ${LIMITE_COMENTARIO} caracteres.` };
  return { valido: true, error: null };
}

// Solo se llama con un formulario válido.
export function construirEntradaDiferencia(angulo: string, f: FormularioDiferencia): EntradaDiferencia {
  const comentario = f.comentario.trim();
  return {
    angulo,
    tipo: f.tipo as TipoDano,
    ...(f.hallazgoInicialId ? { hallazgoInicialId: f.hallazgoInicialId } : {}),
    ...(comentario !== '' ? { comentario } : {}),
  };
}

export const construirCorreccion = (tipoFinal: TipoDano, hallazgoInicialId: string | null): EntradaAuditoria => ({
  accion: 'corregir',
  tipoFinal,
  ...(hallazgoInicialId ? { hallazgoInicialId } : {}),
});
