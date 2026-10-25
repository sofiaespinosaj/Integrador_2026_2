import type { MarcaAngulo, VistaAnguloComparativo, VistaDiferenciaComparativa } from './tipos';

// HU19 · T38 — Textos en español de la pantalla del conductor. PURO. Nunca «null», «undefined» ni «NaN» a la vista.

// Aviso del texto legal propuesto (T14, [REVISIÓN LEGAL]): se muestra solo cuando el reporte lo generó la IA.
export const AVISO_IA_CONDUCTOR =
  'Análisis automático de apoyo. Una herramienta de inteligencia artificial comparó las fotos iniciales y finales y propone posibles diferencias. No es una decisión: tú revisas cada una, la confirmas, la corriges o la descartas. Lo que confirmes lo verá el cliente.';

export const TIPO_DESCONOCIDO = 'Otro daño';

export const tituloDiferencia = (d: VistaDiferenciaComparativa, numero: number): string => `Diferencia ${numero}: ${d.tipoEtiqueta ?? TIPO_DESCONOCIDO}`;

export function etiquetaEstadoDiferencia(d: VistaDiferenciaComparativa): string {
  switch (d.estado) {
    case 'propuesta':
      return 'Propuesta por el análisis, por revisar';
    case 'confirmada':
      return 'Confirmada';
    case 'corregida':
      return 'Corregida';
    case 'descartada':
      return 'Descartada';
    case 'agregada_a_mano':
      return 'Agregada por ti';
  }
}

// Revisada = el conductor ya decidió; solo la propuesta queda por revisar.
export const estaRevisada = (d: VistaDiferenciaComparativa): boolean => d.estado !== 'propuesta';

// Texto del lector de pantalla: EMPIEZA por el título visible y suma ángulo, estado, categoría y banda.
export function etiquetaAccesibleDiferencia(d: VistaDiferenciaComparativa, numero: number, anguloEtiqueta: string): string {
  return [tituloDiferencia(d, numero), `en ${anguloEtiqueta}`, etiquetaEstadoDiferencia(d), d.categoriaEtiqueta, d.textoBanda].filter((t): t is string => typeof t === 'string' && t !== '').join('. ');
}

export function textoMarca(marca: MarcaAngulo): string {
  switch (marca) {
    case 'pendiente':
      return 'Sin revisar';
    case 'igual':
      return 'Sin diferencias';
    case 'con_diferencias':
      return 'Con diferencias';
  }
}

// Por qué un ángulo no tiene par de fotos para revisar (nulo si es comparable).
export function textoDelAngulo(a: VistaAnguloComparativo): string | null {
  if (a.resultado === 'comparable') return null;
  if (a.resultado === 'sin_base_inicial') return 'Este ángulo no tiene foto inicial para comparar.';
  return a.textoExcepcion ?? 'Este ángulo no se pudo comparar.';
}
