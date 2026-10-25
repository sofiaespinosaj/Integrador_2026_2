import { esCambio, esVigente, type Categoria, type EstadoDiferencia, type ResultadoAngulo } from './clasificacion.js';

// HU19 — Porcentaje de coincidencia y cobertura (RH19-20 a RH19-23, D4). PURO. La función SQL `hu19_confirmar_reporte` replica estas reglas: la
// MISMA tabla de casos se usa en la prueba unitaria y en la prueba SQL.
//
//   C = ángulos `comparable`
//   N = ángulos comparables con ≥ 1 diferencia vigente (confirmada|corregida|agregada_a_mano) de categoría dano_nuevo o alteracion_pintura
//   porcentaje = C = 0 ? null : round((C − N) / C × 100, 1)
//   cobertura  = C / (comparables + no_comparables)       (los `sin_base_inicial` no son «exigidos»)
// Nunca 0 % ni 100 % cuando C = 0: no hay porcentaje.

export interface DiferenciaParaCalculo {
  origen: 'ia' | 'conductor';
  estado: EstadoDiferencia;
  categoria: Categoria | null;
}

export interface AnguloParaCalculo {
  resultado: ResultadoAngulo;
  diferencias: readonly DiferenciaParaCalculo[];
}

export interface ResumenComparativo {
  exigidos: number;
  comparables: number;
  conCambios: number;
  // null cuando no hay ángulos comparables.
  porcentaje: number | null;
  // Entre 0 y 1; null cuando no hay ángulos exigidos.
  cobertura: number | null;
}

// Un decimal, redondeando .5 hacia arriba (igual que `round(numeric, 1)` de PostgreSQL con valores positivos).
function aUnDecimal(parte: number, total: number): number {
  return Math.round((parte * 1000) / total) / 10;
}

// (comparables − con cambios) / comparables × 100 a un decimal; nulo si no hay comparables o los datos no son coherentes. Es la MISMA regla que
// `public.hu19_porcentaje(c, n)` de la base (migración B2): la prueba SQL y esta usan la misma tabla de casos.
export function porcentajeDe(comparables: number, conCambios: number): number | null {
  if (!Number.isInteger(comparables) || !Number.isInteger(conCambios) || comparables <= 0 || conCambios < 0 || conCambios > comparables) return null;
  return aUnDecimal(comparables - conCambios, comparables);
}

function contar(angulos: readonly AnguloParaCalculo[], cambia: (a: AnguloParaCalculo) => boolean) {
  const comparables = angulos.filter((a) => a.resultado === 'comparable');
  const noComparables = angulos.filter((a) => a.resultado === 'no_comparable').length;
  const conCambios = comparables.filter(cambia).length;
  return { comparables: comparables.length, exigidos: comparables.length + noComparables, conCambios };
}

// Porcentaje FINAL, sobre lo auditado por el conductor.
export function resumirAuditado(angulos: readonly AnguloParaCalculo[]): ResumenComparativo {
  const { comparables, exigidos, conCambios } = contar(angulos, (a) =>
    a.diferencias.some((d) => esVigente(d.estado) && esCambio(d.categoria)),
  );
  return {
    exigidos,
    comparables,
    conCambios,
    porcentaje: porcentajeDe(comparables, conCambios),
    cobertura: exigidos === 0 ? null : comparables / exigidos,
  };
}

// Porcentaje CRUDO de la IA: ángulos comparables con ≥ 1 diferencia propuesta por la IA (cualquier estado, antes de auditar). Solo modo IA.
export function porcentajeIa(angulos: readonly AnguloParaCalculo[]): number | null {
  const { comparables, conCambios } = contar(angulos, (a) => a.diferencias.some((d) => d.origen === 'ia'));
  return porcentajeDe(comparables, conCambios);
}

function formatear(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ',');
}

// La frase que se le explica al usuario (RH19-23). Sin porcentaje: «No se pudo comparar».
export function explicarPorcentaje(resumen: ResumenComparativo): string {
  if (resumen.porcentaje === null) return 'No se pudo comparar ningún ángulo.';
  const iguales = resumen.comparables - resumen.conCambios;
  const cola = `que cuando recibimos tu vehículo (${formatear(resumen.porcentaje)} %).`;
  if (resumen.comparables === 1) return `El único ángulo que pudimos comparar ${iguales === 1 ? 'quedó igual' : 'no quedó igual'} ${cola}`;
  return `De los ${resumen.comparables} ángulos que pudimos comparar, ${iguales} ${iguales === 1 ? 'quedó igual' : 'quedaron igual'} ${cola}`;
}

export function explicarCobertura(resumen: ResumenComparativo): string {
  if (resumen.exigidos === 0) return 'No hubo ángulos para comparar.';
  const sin = resumen.exigidos - resumen.comparables;
  const base = `Se compararon ${resumen.comparables} de ${resumen.exigidos} ángulos exigidos.`;
  return sin === 0 ? base : `${base} ${sin === 1 ? '1 ángulo no se pudo fotografiar' : `${sin} ángulos no se pudieron fotografiar`}.`;
}
