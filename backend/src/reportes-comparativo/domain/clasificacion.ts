import { esTipoDano } from '../../reportes-inicial/domain/tipos-dano.js';

// HU19 — Clasificación de las diferencias (RH19-24, design §2.3). PURA.
//
// «Intacto» NO es una categoría: es un ángulo comparable sin diferencias confirmadas, y se deriva (nunca lo declara la IA).
// «Preexistente» sale de un enlace `hallazgoInicialId` que fija el CONDUCTOR al auditar; la IA no puede declararlo.

export const RESULTADOS_ANGULO = ['comparable', 'no_comparable', 'sin_base_inicial'] as const;
export type ResultadoAngulo = (typeof RESULTADOS_ANGULO)[number];

export const ESTADOS_DIFERENCIA = ['propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano'] as const;
export type EstadoDiferencia = (typeof ESTADOS_DIFERENCIA)[number];

export const CATEGORIAS = ['preexistente', 'alteracion_pintura', 'dano_nuevo'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const ETIQUETAS_CATEGORIA: Readonly<Record<Categoria, string>> = Object.freeze({
  preexistente: 'Ya estaba en el reporte inicial',
  alteracion_pintura: 'Alteración de pintura',
  dano_nuevo: 'Posible daño nuevo',
});

// Una diferencia «vigente» es la que el conductor dejó como real: confirmada, corregida o agregada a mano.
export function esVigente(estado: EstadoDiferencia): boolean {
  return estado === 'confirmada' || estado === 'corregida' || estado === 'agregada_a_mano';
}

export interface EntradaCategoria {
  hallazgoInicialId: string | null | undefined;
  tipoFinal: string | null | undefined;
}

// preexistente (hay enlace) > alteración de pintura (tipo final alteracion_pintura) > posible daño nuevo. Sin tipo final válido no hay categoría.
export function categoriaDe({ hallazgoInicialId, tipoFinal }: EntradaCategoria): Categoria | null {
  if (typeof tipoFinal !== 'string' || !esTipoDano(tipoFinal)) return null;
  if (typeof hallazgoInicialId === 'string' && hallazgoInicialId !== '') return 'preexistente';
  return tipoFinal === 'alteracion_pintura' ? 'alteracion_pintura' : 'dano_nuevo';
}

// Cuenta como CAMBIO (resta del porcentaje) solo un posible daño nuevo o una alteración de pintura; lo preexistente no resta.
export function esCambio(categoria: Categoria | null): boolean {
  return categoria === 'dano_nuevo' || categoria === 'alteracion_pintura';
}
