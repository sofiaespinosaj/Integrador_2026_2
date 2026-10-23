// HU19 — Máquina de estados del reporte comparativo (PURA: sin base ni red). Refleja los triggers de la migración A; la base es la última
// palabra, aquí se responde con un mensaje claro ANTES de llegar a ella (design §2.5).
//
//   generando → borrador_ia | borrador_manual → confirmado_conductor → validado_cliente
//                                                                    └→ con_desacuerdo → resuelto_admin
//
// `validado_cliente` y `resuelto_admin` son TERMINALES. «Sin respuesta» no es un estado: se calcula al leer (confirmado_at + 24 h).

export const ESTADOS_COMPARATIVO = [
  'generando',
  'borrador_ia',
  'borrador_manual',
  'confirmado_conductor',
  'validado_cliente',
  'con_desacuerdo',
  'resuelto_admin',
] as const;
export type EstadoComparativo = (typeof ESTADOS_COMPARATIVO)[number];

// Map y no un objeto literal: «toString», «__proto__» y similares no existen como estados.
const SIGUIENTES = new Map<EstadoComparativo, readonly EstadoComparativo[]>([
  ['generando', ['borrador_ia', 'borrador_manual']],
  ['borrador_ia', ['confirmado_conductor']],
  ['borrador_manual', ['confirmado_conductor']],
  ['confirmado_conductor', ['validado_cliente', 'con_desacuerdo']],
  ['con_desacuerdo', ['resuelto_admin']],
  ['validado_cliente', []],
  ['resuelto_admin', []],
]);

const ESTADOS = new Set<string>(ESTADOS_COMPARATIVO);

export function esEstadoComparativo(valor: unknown): valor is EstadoComparativo {
  return typeof valor === 'string' && ESTADOS.has(valor);
}

export function esTransicionValida(de: EstadoComparativo, a: EstadoComparativo): boolean {
  return SIGUIENTES.get(de)?.includes(a) ?? false;
}

// Terminales: nadie los cambia nunca más (salvo poner en NULL un comentario por anonimización, que lo resuelve la base).
export function esTerminal(estado: EstadoComparativo): boolean {
  return estado === 'validado_cliente' || estado === 'resuelto_admin';
}

// El conductor audita (confirma, corrige, descarta, agrega, marca) solo mientras el reporte es un borrador.
export function esBorrador(estado: EstadoComparativo): boolean {
  return estado === 'borrador_ia' || estado === 'borrador_manual';
}

// El cliente nunca ve un reporte generándose o en borrador (RH19-40).
export function puedeVerElCliente(estado: EstadoComparativo): boolean {
  return estado === 'confirmado_conductor' || estado === 'validado_cliente' || estado === 'con_desacuerdo' || estado === 'resuelto_admin';
}

// El conductor puede entregar el vehículo solo con el reporte validado por el cliente o resuelto por el administrador (RH19-50).
export function habilitaEntrega(estado: EstadoComparativo): boolean {
  return estado === 'validado_cliente' || estado === 'resuelto_admin';
}
