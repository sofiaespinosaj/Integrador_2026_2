// HU15 — Tipos de daño del reporte (RH15-13). El enum es CERRADO y coincide con el CHECK de reporte_hallazgos.tipo (migración A): lo
// que el modelo devuelva fuera de esta lista se descarta en el validador.

export const TIPOS_DANO = ['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'] as const;
export type TipoDano = (typeof TIPOS_DANO)[number];

export const ETIQUETAS_TIPO_DANO: Readonly<Record<TipoDano, string>> = Object.freeze({
  rayon: 'Rayón',
  golpe: 'Golpe',
  abolladura: 'Abolladura',
  pieza_faltante: 'Pieza faltante',
  alteracion_pintura: 'Alteración de pintura',
});

const TIPOS = new Set<string>(TIPOS_DANO);

// Acepta cualquier valor (la salida del modelo no es confiable): solo el texto exacto de la lista es un tipo.
export function esTipoDano(valor: unknown): valor is TipoDano {
  return typeof valor === 'string' && TIPOS.has(valor);
}

export function etiquetaTipoDano(tipo: string): string | undefined {
  return esTipoDano(tipo) ? ETIQUETAS_TIPO_DANO[tipo] : undefined;
}
