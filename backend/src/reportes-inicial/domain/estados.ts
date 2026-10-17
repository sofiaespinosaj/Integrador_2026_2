// HU15 — Máquina de estados del reporte de estado inicial (PURA: sin base ni red). Refleja el trigger hu15_reporte_antes_update de la
// migración B; la base es la última palabra, aquí se responde con un mensaje claro ANTES de llegar a ella.
//
//   generando → borrador_ia | borrador_manual → enviado_cliente → aceptado | con_discrepancia → (ajustar) reemplazado
//
// `aceptado` y `reemplazado` son TERMINALES. Una versión nueva solo nace desde `con_discrepancia` (al ajustar) y empieza en
// `borrador_manual`. «Sin respuesta» no es un estado: se calcula al leer (enviado_at + 24 h).

export const ESTADOS_REPORTE = [
  'generando',
  'borrador_ia',
  'borrador_manual',
  'enviado_cliente',
  'aceptado',
  'con_discrepancia',
  'reemplazado',
] as const;
export type EstadoReporte = (typeof ESTADOS_REPORTE)[number];

// Map y no un objeto literal: «toString», «__proto__» y similares no existen como estados.
const SIGUIENTES = new Map<EstadoReporte, readonly EstadoReporte[]>([
  ['generando', ['borrador_ia', 'borrador_manual']],
  ['borrador_ia', ['enviado_cliente']],
  ['borrador_manual', ['enviado_cliente']],
  ['enviado_cliente', ['aceptado', 'con_discrepancia']],
  ['con_discrepancia', ['reemplazado']],
  ['aceptado', []],
  ['reemplazado', []],
]);

export function esTransicionValida(de: EstadoReporte, a: EstadoReporte): boolean {
  return SIGUIENTES.get(de)?.includes(a) ?? false;
}

// Aceptado y reemplazado no cambian nunca más (RH15-40).
export function esTerminal(estado: EstadoReporte): boolean {
  return estado === 'aceptado' || estado === 'reemplazado';
}

// El conductor audita (confirma, descarta, agrega) solo mientras el reporte es un borrador.
export function esBorrador(estado: EstadoReporte): boolean {
  return estado === 'borrador_ia' || estado === 'borrador_manual';
}

// El cliente nunca ve un reporte generándose, en borrador ni reemplazado (RH15-27).
export function puedeVerElCliente(estado: EstadoReporte): boolean {
  return estado === 'enviado_cliente' || estado === 'aceptado' || estado === 'con_discrepancia';
}
