// HU15 · D11 · RH15-79 — El nombre de la toma que ve el modelo junto al alias («Photo F1 (rear of the car):»). PURO: una tabla FIJA del servidor, en inglés (como el
// prompt). Nunca sale de datos del usuario: un ángulo que no esté en la tabla va solo con el alias.
const ETIQUETAS: ReadonlyMap<string, string> = new Map([
  ['frontal', 'front of the car'],
  ['trasera', 'rear of the car'],
  ['lateral_izquierdo', 'left side of the car'],
  ['lateral_derecho', 'right side of the car'],
  ['capo', 'hood'],
  ['rueda_delantera_izquierda', 'front left wheel'],
  ['rueda_delantera_derecha', 'front right wheel'],
  ['rueda_trasera_izquierda', 'rear left wheel'],
  ['rueda_trasera_derecha', 'rear right wheel'],
  ['tablero', 'dashboard'],
  ['asientos', 'seats'],
  ['baul', 'trunk'],
  ['habitaculo', 'cabin interior'],
]);

// null si el ángulo no está en la tabla (Map: «toString» o «__proto__» no existen como ángulo).
export function etiquetaTomaIngles(angulo: string): string | null {
  return typeof angulo === 'string' ? (ETIQUETAS.get(angulo) ?? null) : null;
}

export function textoDeFoto(alias: string, angulo: string): string {
  const etiqueta = etiquetaTomaIngles(angulo);
  return etiqueta === null ? `Photo ${alias}:` : `Photo ${alias} (${etiqueta}):`;
}
